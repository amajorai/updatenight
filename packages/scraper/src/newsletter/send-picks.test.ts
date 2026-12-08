import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { hasPicks, withinIssue } from "./reader-picks.ts";
import { MemoryPicksStore, profileOf } from "./send-picks.fixtures.ts";
import {
	ProfileBatch,
	type ReaderEmailParts,
	ReaderPicker,
} from "./send-picks.ts";
import {
	MemorySendStore,
	NOW,
	SAMPLE_CONTENT,
	SETTINGS,
} from "./send-store.fixtures.ts";
import { topicsPageUrl } from "./template-props.ts";

const TOPICS_URL = topicsPageUrl(SETTINGS.siteUrl);

/** An issue going out with queued rows for readers of these accounts. */
function setup(accounts: (string | null)[]) {
	const sends = new MemorySendStore();
	const issue = sends.addIssue("weekly", "sending");
	const store = new MemoryPicksStore(sends);
	const rows = accounts.map((userId, index) => {
		const reader = sends.addReader({ userId });
		const row = {
			id: `d${String(index).padStart(3, "0")}`,
			issueId: issue.id,
			subscriberId: reader.id,
			to: reader.email,
			status: "queued" as const,
			claimedAt: null,
		};
		sends.deliveries.push(row);
		return row;
	});
	const logs: string[] = [];
	const picker = (batchSize?: number) =>
		new ReaderPicker(
			{
				issue,
				log: (line) => logs.push(line),
				siteUrl: SETTINGS.siteUrl,
				store,
			},
			batchSize
		);
	return { issue, logs, picker, rows, sends, store };
}

describe("ReaderPicker", () => {
	it("gives a reader with topics their picks and stores the new links once", async () => {
		const { issue, picker, rows, store } = setup(["u1"]);
		store.profiles.set("u1", profileOf({ topics: ["developer-tools"] }));
		const before = issue.links.map((link) => link.url);
		const parts = await picker().forReader({
			deliveryId: rows[0]?.id ?? "",
			now: NOW,
			userId: "u1",
		});
		expect(parts.forYou?.tools.map((tool) => tool.entryId)).toEqual(["e1"]);
		expect(parts.forYou?.tools[0]?.reason).toBeTruthy();
		expect(parts.forYou?.basis).toBeTruthy();
		const urls = parts.links.map((link) => link.url);
		// The stored list keeps its order; new links only follow it.
		expect(urls.slice(0, before.length)).toEqual(before);
		expect(urls).toContain(TOPICS_URL);
		expect(new Set(urls).size).toBe(urls.length);
		expect(issue.links.map((link) => link.url)).toEqual(urls);
	});

	it("gives a reader without an account, or with nothing to pick by, the general issue", async () => {
		const { issue, picker, rows, store } = setup([null, "u2"]);
		const run = picker();
		const anonymous = await run.forReader({
			deliveryId: rows[0]?.id ?? "",
			now: NOW,
			userId: null,
		});
		const blank = await run.forReader({
			deliveryId: rows[1]?.id ?? "",
			now: NOW,
			userId: "u2",
		});
		for (const parts of [anonymous, blank]) {
			expect(parts.forYou).toBeUndefined();
			expect(parts.links).toEqual(issue.links);
		}
		expect(store.storeCalls).toBe(0);
		expect(store.candidateReads).toBe(0);
	});

	it("leaves the block out when no pick fits the reader", async () => {
		const { picker, rows, store } = setup(["u3"]);
		store.profiles.set("u3", profileOf({ topics: ["games-hardware"] }));
		const parts = await picker().forReader({
			deliveryId: rows[0]?.id ?? "",
			now: NOW,
			userId: "u3",
		});
		expect(parts.forYou).toBeUndefined();
		expect(store.storeCalls).toBe(0);
	});

	it("sends the general issue when one profile cannot be read, and goes on", async () => {
		const { logs, picker, rows, store } = setup(["bad", "u4"]);
		store.broken.add("bad");
		store.profiles.set("u4", profileOf({ topics: ["llms"] }));
		const run = picker();
		const failed = await run.forReader({
			deliveryId: rows[0]?.id ?? "",
			now: NOW,
			userId: "bad",
		});
		expect(failed.forYou).toBeUndefined();
		const next = await run.forReader({
			deliveryId: rows[1]?.id ?? "",
			now: NOW,
			userId: "u4",
		});
		expect(next.forYou?.stories.map((story) => story.newsId)).toEqual(["n1"]);
		expect(logs).toHaveLength(1);
		expect(logs[0]).toContain("picks of one reader left out");
		expect(logs[0]).not.toContain("@");
	});

	it("reads the candidates once per run and again after a failed read", async () => {
		const { picker, rows, store } = setup(["u5", "u6", "u7"]);
		for (const id of ["u5", "u6", "u7"]) {
			store.profiles.set(id, profileOf({ topics: ["llms"] }));
		}
		const original = store.candidates.bind(store);
		let failNext = true;
		store.candidates = (content) => {
			if (failNext) {
				failNext = false;
				return Promise.reject(new Error("entries read failed"));
			}
			return original(content);
		};
		const run = picker();
		const results: ReaderEmailParts[] = [];
		for (const [index, userId] of ["u5", "u6", "u7"].entries()) {
			results.push(
				await run.forReader({
					deliveryId: rows[index]?.id ?? "",
					now: NOW,
					userId,
				})
			);
		}
		expect(results.map((parts) => hasPicks(parts.forYou))).toEqual([
			false,
			true,
			true,
		]);
		expect(store.candidateReads).toBe(1);
	});

	it("stores a link once when two runs add it at the same time", async () => {
		const { issue, picker, rows, store } = setup(["u8", "u9"]);
		store.profiles.set("u8", profileOf({ topics: ["developer-tools"] }));
		store.profiles.set("u9", profileOf({ topics: ["developer-tools"] }));
		const [first, second] = await Promise.all([
			picker().forReader({
				deliveryId: rows[0]?.id ?? "",
				now: NOW,
				userId: "u8",
			}),
			picker().forReader({
				deliveryId: rows[1]?.id ?? "",
				now: NOW,
				userId: "u9",
			}),
		]);
		const stored = issue.links.map((link) => link.url);
		expect(stored.filter((url) => url === TOPICS_URL)).toHaveLength(1);
		expect(first?.links.map((link) => link.url)).toEqual(stored);
		expect(second?.links.map((link) => link.url)).toEqual(stored);
	});

	it("does not write links again for the next reader with the same links", async () => {
		const { picker, rows, store } = setup(["u10", "u11"]);
		store.profiles.set("u10", profileOf({ topics: ["developer-tools"] }));
		store.profiles.set("u11", profileOf({ topics: ["developer-tools"] }));
		const run = picker();
		for (const [index, userId] of ["u10", "u11"].entries()) {
			await run.forReader({
				deliveryId: rows[index]?.id ?? "",
				now: NOW,
				userId,
			});
		}
		expect(store.storeCalls).toBe(1);
	});
});

describe("ProfileBatch", () => {
	it("reads the profiles of the next readers in one batch and gives each out once", async () => {
		const { issue, rows, store } = setup(["a", null, "b", "c", "d"]);
		for (const id of ["a", "b", "c", "d"]) {
			store.profiles.set(id, profileOf({ topics: ["llms"] }));
		}
		const batch = new ProfileBatch(store, issue.id, 3);
		await batch.take("a", rows[0]?.id ?? "", NOW);
		// Rows 0 to 2 were looked at: a and b (row 1 has no account).
		expect(store.profileReads).toEqual(["a", "b"]);
		expect(batch.waiting).toBe(1);
		await batch.take("b", rows[2]?.id ?? "", NOW);
		expect(store.upcomingCalls).toBe(1);
		await batch.take("c", rows[3]?.id ?? "", NOW);
		expect(store.upcomingCalls).toBe(2);
		expect(store.profileReads).toEqual(["a", "b", "c", "d"]);
	});

	it("never gives one account's read to another account", async () => {
		const { issue, rows, store } = setup(["a", "b"]);
		store.profiles.set("a", profileOf({ topics: ["llms"] }));
		const batch = new ProfileBatch(store, issue.id, 5);
		expect(await batch.take("a", rows[0]?.id ?? "", NOW)).not.toBeNull();
		expect(await batch.take("b", rows[1]?.id ?? "", NOW)).toBeNull();
		// A second email of the same account reads its profile again.
		expect(await batch.take("a", rows[0]?.id ?? "", NOW)).not.toBeNull();
		expect(store.profileReads.filter((id) => id === "a")).toHaveLength(2);
	});

	it("reads the reader alone when the queue cannot be read", async () => {
		const { issue, rows, store } = setup(["a", "b"]);
		store.profiles.set("a", profileOf({ topics: ["llms"] }));
		store.upcomingAccounts = () =>
			Promise.reject(new Error("queue read failed"));
		const batch = new ProfileBatch(store, issue.id, 5);
		expect(await batch.take("a", rows[0]?.id ?? "", NOW)).not.toBeNull();
		expect(store.profileReads).toEqual(["a"]);
	});
});

describe("withinIssue", () => {
	it("keeps only picks of the issue's own content", () => {
		const [tool] = SAMPLE_CONTENT.tools;
		const [story] = SAMPLE_CONTENT.news;
		if (!(tool && story)) {
			throw new Error("sample content has a tool and a story");
		}
		const picks = withinIssue(
			{
				basis: "From LLMs and models.",
				tools: [tool, { ...tool, entryId: "other" }],
				stories: [{ ...story, newsId: "paid-daily-story" }],
			},
			SAMPLE_CONTENT
		);
		expect(picks.tools.map((pick) => pick.entryId)).toEqual(["e1"]);
		expect(picks.stories).toEqual([]);
		expect(hasPicks(picks)).toBe(true);
		expect(hasPicks({ stories: [], tools: [] })).toBe(false);
		expect(hasPicks(undefined)).toBe(false);
	});
});
