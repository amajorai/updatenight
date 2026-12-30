import { describe, expect, test } from "bun:test";
import { type Doc, FIXED_NOW, fakeDeps, payloadOf } from "./fake-store.ts";
import {
	type GithubStarredItem,
	parseStarredItems,
} from "./github-stars-source.ts";
import { ingestMessages, reconcileLegacyRows, upsertShares } from "./ingest.ts";
import { WAITING_TRIAGE } from "./job.ts";
import { GITHUB_STARS_CHANNEL, type SourceMessage } from "./shares.ts";

function message(
	id: string,
	text: string,
	date: string,
	overrides: Partial<SourceMessage> = {}
): SourceMessage {
	return {
		kind: "discord",
		id,
		channelId: "c1",
		channelName: "tools",
		date: new Date(date),
		text,
		embeds: [],
		...overrides,
	};
}

function star(name: string, fields: Partial<GithubStarredItem["repo"]> = {}) {
	return {
		starred_at: "2025-05-01T00:00:00Z",
		repo: {
			full_name: name,
			html_url: `https://github.com/${name}`,
			description: `${name} does things`,
			private: false,
			...fields,
		},
	};
}

describe("ingest of chat messages", () => {
	test("one row per kind and canonical URL, earliest share as context; a rerun changes nothing", async () => {
		const fake = fakeDeps();
		const messages = [
			message(
				"m1",
				"nice tool https://www.acme.dev/?utm_source=discord",
				"2025-01-01T00:00:00Z"
			),
			message("m2", "again https://acme.dev/", "2024-12-01T00:00:00Z"),
			message(
				"m3",
				"lol https://tenor.com/view/cat-123 https://twitter.com/someone/status/1?s=20",
				"2025-01-02T00:00:00Z"
			),
			message("t1", "https://acme.dev", "2025-01-03T00:00:00Z", {
				kind: "telegram",
				channelId: undefined,
			}),
		];

		const first = await ingestMessages(fake.deps, messages);

		expect(first).toMatchObject({
			messages: 4,
			urls: 3,
			inserted: 3,
			updated: 0,
			unchanged: 0,
			legacyFixed: 0,
			legacyMerged: 0,
			skippedArchived: 0,
		});
		expect(
			fake.RawSource.docs.map((row) => `${row.kind} ${row.url}`).sort()
		).toEqual([
			"discord https://acme.dev",
			"discord https://x.com/someone/status/1",
			"telegram https://acme.dev",
		]);
		const acme = fake.RawSource.one({
			kind: "discord",
			url: "https://acme.dev",
		});
		expect(acme).toMatchObject({
			ref: "m2",
			rawText: "again https://acme.dev/",
			processed: false,
			sourceDate: new Date("2024-12-01T00:00:00Z"),
		});
		expect(payloadOf(acme)).toMatchObject({
			channelId: "c1",
			channelName: "tools",
			messageId: "m2",
			messageIds: ["m2", "m1"],
			shares: 2,
		});

		const again = await ingestMessages(fake.deps, messages);
		expect(again).toMatchObject({ inserted: 0, updated: 0, unchanged: 3 });
		expect(fake.RawSource.docs).toHaveLength(3);
	});

	test("a later run adds its shares to the row and an earlier share takes over the context", async () => {
		const fake = fakeDeps();
		await ingestMessages(fake.deps, [
			message("m1", "first look https://acme.dev", "2025-01-01T00:00:00Z"),
		]);

		const later = await ingestMessages(fake.deps, [
			message("m9", "still good https://acme.dev", "2025-02-01T00:00:00Z"),
		]);
		expect(later).toMatchObject({ updated: 1, inserted: 0 });
		const row = () => fake.RawSource.one({ url: "https://acme.dev" });
		expect(payloadOf(row())).toMatchObject({
			messageId: "m1",
			messageIds: ["m1", "m9"],
			shares: 2,
		});

		const earlier = await ingestMessages(fake.deps, [
			message("m0", "the very first https://acme.dev", "2024-06-01T00:00:00Z"),
		]);
		expect(earlier.updated).toBe(1);
		expect(row()).toMatchObject({
			ref: "m0",
			sourceDate: new Date("2024-06-01T00:00:00Z"),
			// The stored text of the row is never replaced.
			rawText: "first look https://acme.dev",
		});
		expect(payloadOf(row())).toMatchObject({
			messageId: "m0",
			text: "the very first https://acme.dev",
			messageIds: ["m0", "m1", "m9"],
			shares: 3,
		});
	});

	test("a row of the old scraper without a payload gets one", async () => {
		const fake = fakeDeps();
		const id = fake.RawSource.seed({
			kind: "discord",
			url: "https://acme.dev",
			processed: false,
			sourceDate: new Date("2025-02-01T00:00:00Z"),
		});

		const result = await ingestMessages(fake.deps, [
			message("m1", "https://acme.dev", "2025-03-01T00:00:00Z"),
		]);

		expect(result).toMatchObject({ updated: 1, inserted: 0 });
		expect(fake.RawSource.byId(id)).toMatchObject({
			ref: "m1",
			rawText: "https://acme.dev",
			sourceDate: new Date("2025-02-01T00:00:00Z"),
		});
		expect(payloadOf(fake.RawSource.byId(id)).messageIds).toEqual(["m1"]);
	});

	test("a concurrent insert of the same URL is read back once; other write errors are thrown", async () => {
		const fake = fakeDeps();
		const create = fake.RawSource.create.bind(fake.RawSource);
		let creates = 0;
		fake.RawSource.create = async (doc: Doc) => {
			creates++;
			// Another run inserts the same row first.
			await create(doc);
			throw Object.assign(new Error("E11000 duplicate key"), { code: 11_000 });
		};
		const share = [message("m1", "https://acme.dev", "2025-01-01T00:00:00Z")];

		const result = await ingestMessages(fake.deps, share);
		expect(result).toMatchObject({ inserted: 0, unchanged: 1 });
		expect(creates).toBe(1);
		expect(fake.RawSource.docs).toHaveLength(1);

		const racing = fakeDeps();
		racing.RawSource.create = () =>
			Promise.reject(
				Object.assign(new Error("E11000 duplicate key"), { code: 11_000 })
			);
		await expect(ingestMessages(racing.deps, share)).rejects.toThrow("E11000");

		const broken = fakeDeps();
		broken.RawSource.create = () => Promise.reject(new Error("disk full"));
		await expect(ingestMessages(broken.deps, share)).rejects.toThrow(
			"disk full"
		);
	});
});

describe("reconciling rows of older runs", () => {
	test("canonical URLs, rule skips, merges into a canonical twin and reopened rows", async () => {
		const fake = fakeDeps();
		const { RawSource } = fake;
		const twin = RawSource.seed({
			kind: "discord",
			url: "https://acme.dev",
			processed: false,
			sourceDate: new Date("2025-03-01T00:00:00Z"),
		});
		const variant = RawSource.seed({
			kind: "discord",
			url: "https://www.acme.dev/",
			processed: false,
			sourceDate: new Date("2025-02-01T00:00:00Z"),
		});
		const tracked = RawSource.seed({
			kind: "discord",
			url: "https://Beta.dev/?utm_source=x",
			processed: true,
		});
		const gif = RawSource.seed({
			kind: "discord",
			url: "https://tenor.com/view/cat-1",
			processed: false,
		});
		const broken = RawSource.seed({ kind: "discord", url: "not a url" });
		const triagedGif = RawSource.seed({
			kind: "discord",
			url: "https://giphy.com/x",
			triage: { type: "news" },
		});
		const closed = RawSource.seed({
			kind: "discord",
			url: "https://delta.dev",
			processed: true,
		});
		const withEntry = RawSource.seed({
			kind: "discord",
			url: "https://gamma.dev",
			processed: true,
			entryId: "entry1",
		});
		const otherKind = RawSource.seed({
			kind: "telegram",
			url: "https://www.omega.dev/",
		});

		const counts = await reconcileLegacyRows(fake.deps, ["discord"]);

		expect(counts).toEqual({ fixed: 4, merged: 1 });
		expect(RawSource.byId(variant)).toMatchObject({
			mergedInto: twin,
			processed: true,
			url: "https://www.acme.dev/",
		});
		expect(RawSource.byId(twin)?.sourceDate).toEqual(
			new Date("2025-02-01T00:00:00Z")
		);
		expect(RawSource.byId(tracked)).toMatchObject({
			url: "https://beta.dev",
			processed: false,
		});
		expect(RawSource.byId(gif)).toMatchObject({
			triage: {
				type: "skip",
				skipReason: "gif",
				model: "rules",
				at: FIXED_NOW,
			},
			processed: true,
		});
		expect(RawSource.byId(broken)).toMatchObject({
			triage: { type: "skip", skipReason: "invalid url" },
		});
		expect(RawSource.byId(triagedGif)?.triage).toEqual({ type: "news" });
		expect(RawSource.byId(closed)?.processed).toBeFalse();
		expect(RawSource.byId(withEntry)?.processed).toBeTrue();
		expect(RawSource.byId(otherKind)?.url).toBe("https://www.omega.dev/");

		// A second pass finds nothing left to do.
		expect(await reconcileLegacyRows(fake.deps, ["discord"])).toEqual({
			fixed: 0,
			merged: 0,
		});
	});

	test("a later twin keeps its own earlier date", async () => {
		const fake = fakeDeps();
		const twin = fake.RawSource.seed({
			kind: "discord",
			url: "https://acme.dev",
			sourceDate: new Date("2024-01-01T00:00:00Z"),
		});
		fake.RawSource.seed({
			kind: "discord",
			url: "https://acme.dev/",
			sourceDate: new Date("2025-01-01T00:00:00Z"),
		});
		await reconcileLegacyRows(fake.deps, ["discord"]);
		expect(fake.RawSource.byId(twin)?.sourceDate).toEqual(
			new Date("2024-01-01T00:00:00Z")
		);
	});
});

describe("ingest of GitHub stars", () => {
	test("stores new stars and leaves out the ones the chat scrape already handled", async () => {
		const fake = fakeDeps();
		fake.RawSource.seed({
			kind: "discord",
			url: "https://github.com/acme/shared",
		});
		fake.Entry.seed({
			kind: "tool",
			slug: "catalog",
			repoUrl: "https://github.com/acme/catalog",
			status: "published",
			aiProcessed: true,
		});
		const legacy = fake.RawSource.seed({
			kind: "github",
			url: "https://github.com/acme/legacy",
		});
		fake.RawSource.seed({
			kind: "github",
			url: "https://github.com/acme/again",
			rawPayload: {
				channelName: GITHUB_STARS_CHANNEL,
				messageId: "star:acme/again",
				messageIds: ["star:acme/again"],
				shares: 1,
				embeds: [],
				text: "old",
			},
			sourceDate: new Date("2025-05-01T00:00:00Z"),
		});
		const stars = parseStarredItems([
			star("acme/new", { homepage: "https://acme-new.dev" }),
			star("acme/shared"),
			star("acme/catalog"),
			star("acme/legacy"),
			star("acme/old", { archived: true }),
		]);

		const result = await ingestMessages(fake.deps, stars.messages, {
			skippedArchived: stars.archived,
		});

		expect(result).toMatchObject({
			messages: 4,
			urls: 4,
			inserted: 1,
			skippedShared: 1,
			skippedCatalog: 1,
			skippedLegacy: 1,
			skippedArchived: 1,
		});
		const added = fake.RawSource.one({ url: "https://github.com/acme/new" });
		expect(added).toMatchObject({ kind: "github", ref: "star:acme/new" });
		expect(payloadOf(added).channelName).toBe(GITHUB_STARS_CHANNEL);
		// The homepage of a star is not a second row.
		expect(fake.RawSource.one({ url: "https://acme-new.dev" })).toBeUndefined();
		expect(fake.RawSource.byId(legacy)?.rawPayload).toBeUndefined();

		// A star that already has a star row passes, so a rerun stays idempotent.
		const again = await ingestMessages(
			fake.deps,
			parseStarredItems([star("acme/again")]).messages
		);
		expect(again).toMatchObject({ inserted: 0, skippedLegacy: 0 });
	});

	test("a star share never rewrites a GitHub row of the old import", async () => {
		const fake = fakeDeps();
		const legacy = fake.RawSource.seed({
			kind: "github",
			url: "https://github.com/acme/tool",
			rawText: "old import",
		});
		const counts = await upsertShares(fake.deps, [
			{
				kind: "github",
				url: "https://github.com/acme/tool",
				sourceDate: new Date("2025-05-01T00:00:00Z"),
				payload: {
					channelName: GITHUB_STARS_CHANNEL,
					embeds: [],
					messageId: "star:acme/tool",
					messageIds: ["star:acme/tool"],
					shares: 1,
					text: "star",
				},
			},
		]);
		expect(counts).toEqual({ inserted: 0, updated: 0, unchanged: 1 });
		expect(fake.RawSource.updates).toEqual([]);
		expect(fake.RawSource.byId(legacy)?.rawText).toBe("old import");
	});

	test("a star the old cron route stored and nothing read is taken over once", async () => {
		const fake = fakeDeps();
		const oldRow = (name: string, fields: Doc = {}) =>
			fake.RawSource.seed({
				kind: "github",
				ref: "job-1",
				url: `https://github.com/acme/${name}`,
				rawText: `old text of ${name}`,
				processed: false,
				...fields,
			});
		const left = oldRow("left");
		const handled = [
			oldRow("done", { processed: true }),
			oldRow("tool", { entryId: "entry-1" }),
			oldRow("story", { newsId: "news-1" }),
			oldRow("sorted", { triage: { type: "skip" } }),
		];
		const before = handled.map((id) =>
			structuredClone(fake.RawSource.byId(id))
		);
		const { messages } = parseStarredItems(
			["left", "done", "tool", "story", "sorted"].map((name) =>
				star(`acme/${name}`)
			)
		);

		const result = await ingestMessages(fake.deps, messages);

		expect(result).toMatchObject({
			inserted: 0,
			updated: 1,
			skippedLegacy: 4,
		});
		// It is now a waiting row of the stars import, with its old text kept.
		const waiting = await fake.RawSource.find(WAITING_TRIAGE).lean();
		expect(waiting.map((row) => row._id)).toEqual([left]);
		expect(waiting[0]).toMatchObject({
			rawText: "old text of left",
			rawPayload: { channelName: GITHUB_STARS_CHANNEL },
			processed: false,
		});
		expect(handled.map((id) => fake.RawSource.byId(id))).toEqual(before);

		const again = await ingestMessages(fake.deps, messages);
		expect(again).toMatchObject({ inserted: 0, updated: 0, unchanged: 1 });
	});
});
