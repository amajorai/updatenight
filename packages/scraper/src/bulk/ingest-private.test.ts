import { describe, expect, test } from "bun:test";
import { type Doc, fakeDeps } from "./fake-store.ts";
import {
	type GithubStarredItem,
	parseStarredItems,
} from "./github-stars-source.ts";
import { ingestMessages } from "./ingest.ts";
import { PRIVATE_REPO_SKIP } from "./ingest-stars.ts";
import { WAITING_TRIAGE, waitingFor } from "./job.ts";
import { GITHUB_STARS_CHANNEL } from "./shares.ts";

function star(
	name: string,
	fields: Partial<GithubStarredItem["repo"]> = {}
): GithubStarredItem {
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

describe("ingest of private GitHub stars", () => {
	test("a private star is never stored, and an older row of it that triage or extract would read is closed", async () => {
		const fake = fakeDeps();
		const starRow = (name: string, fields: Doc = {}) =>
			fake.RawSource.seed({
				kind: "github",
				url: `https://github.com/${name}`,
				processed: false,
				rawPayload: {
					channelName: GITHUB_STARS_CHANNEL,
					messageId: `star:${name}`,
					messageIds: [`star:${name}`],
					shares: 1,
					embeds: [],
					text: "private description",
				},
				...fields,
			});
		const waiting = starRow("owner/waiting");
		const triaged = starRow("owner/triaged", {
			triage: { type: "catalog", kind: "tool" },
		});
		const handled = starRow("owner/handled", {
			processed: true,
			triage: { type: "catalog", kind: "tool" },
			entryId: "entry-public-twin",
		});
		const stars = parseStarredItems([
			star("acme/public"),
			star("owner/new-secret", { private: true, visibility: "private" }),
			star("owner/waiting", { private: true }),
			star("owner/triaged", { private: true }),
			star("owner/handled", { private: true }),
		]);

		const result = await ingestMessages(fake.deps, stars.messages, {
			privateUrls: stars.privateUrls,
		});

		expect(result).toMatchObject({
			messages: 1,
			inserted: 1,
			skippedPrivate: 4,
			privateClosed: 2,
		});
		expect(
			fake.RawSource.one({ url: "https://github.com/owner/new-secret" })
		).toBeUndefined();
		for (const id of [waiting, triaged]) {
			expect(fake.RawSource.byId(id)).toMatchObject({
				processed: true,
				triage: { type: "skip", skipReason: PRIVATE_REPO_SKIP, model: "rules" },
			});
		}
		// A row already handled stays as it was, as evidence.
		expect(fake.RawSource.byId(handled)?.triage).toEqual({
			type: "catalog",
			kind: "tool",
		});
		// Only the public star waits for triage; nothing private waits for extract.
		const waitingTriage = await fake.RawSource.find(WAITING_TRIAGE).lean();
		expect(waitingTriage.map((row: Doc) => row.url)).toEqual([
			"https://github.com/acme/public",
		]);
		expect(await fake.RawSource.countDocuments(waitingFor("catalog"))).toBe(0);
	});
});
