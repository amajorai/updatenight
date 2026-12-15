import { describe, expect, test } from "bun:test";
import type { SourceContent } from "./content.ts";
import { runExtract } from "./extract.ts";
import { type Doc, fakeDeps, okPage } from "./fake-store.ts";

// How extract fails, gives up on, or puts off a row whose page it cannot
// read (issue #206: failed rows that never said why).

function catalogRow(url: string, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url,
		processed: false,
		triage: { type: "catalog", kind: "tool", model: "fake-triage" },
		sourceDate: new Date("2025-03-01T00:00:00.000Z"),
		rawPayload: { channelName: "tools", text: url, embeds: [] },
		...fields,
	};
}

function unreadable(url: string, error: string): SourceContent {
	return { state: "unreadable", url, text: "", meta: {}, error };
}

function setup(pages: Record<string, SourceContent>) {
	return fakeDeps({
		answer: () => ({}),
		content: (url) => pages[url] ?? okPage(url),
	});
}

describe("extract on an unreadable page with nothing shared", () => {
	test("logs the URL and the reason of the failed try", async () => {
		const fake = setup({
			"https://slow.dev": unreadable("https://slow.dev", "timeout"),
		});
		const rowId = fake.RawSource.seed(catalogRow("https://slow.dev"));

		await runExtract(fake.deps);

		expect(fake.RawSource.byId(rowId)).toMatchObject({
			attempts: 1,
			failed: false,
		});
		expect(fake.lines).toContain(
			"extract: failed https://slow.dev: page unreadable and no shared context (timeout)"
		);
	});

	test("skips the row with the reason on the last try", async () => {
		const fake = setup({
			"https://walled.dev": unreadable("https://walled.dev", "HTTP 403"),
		});
		const rowId = fake.RawSource.seed(
			catalogRow("https://walled.dev", { attempts: 2 })
		);

		await runExtract(fake.deps);

		expect(fake.prompts).toEqual([]);
		expect(fake.RawSource.byId(rowId)).toMatchObject({
			attempts: 3,
			failed: false,
			processed: true,
			triage: {
				type: "skip",
				skipReason:
					"page unreadable and nothing was shared about it (gave up after 3 tries)",
			},
			lastError: "extract: page unreadable and no shared context (HTTP 403)",
		});
	});

	test("puts a GitHub rate limit off without an attempt or a call", async () => {
		const url = "https://github.com/acme/tool";
		const fake = setup({
			[url]: {
				...unreadable(url, "GitHub API rate limit reached"),
				retryLater: true,
			},
		});
		const rowId = fake.RawSource.seed(catalogRow(url, { attempts: 2 }));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ deferred: 1, errors: 0, calls: 0 });
		expect(fake.prompts).toEqual([]);
		expect(fake.RawSource.byId(rowId)).toMatchObject({
			attempts: 2,
			processed: false,
		});
		expect(fake.RawSource.byId(rowId)?.failed).toBeUndefined();
		expect(fake.lines).toContain(
			`extract: put off ${url}: GitHub API rate limit reached`
		);
	});
});
