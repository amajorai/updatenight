import { describe, expect, test } from "bun:test";
import type { SourceContent } from "./content.ts";
import { type Doc, fakeDeps, okPage, promptItems } from "./fake-store.ts";
import { runNews } from "./news.ts";

// News rows whose page could not be read this time.
const PAGE_URL = "https://slow.dev/post";

const failedPage = (fields: Partial<SourceContent> = {}): SourceContent => ({
	state: "unreadable",
	url: PAGE_URL,
	text: "",
	meta: {},
	error: "timeout",
	...fields,
});

function newsRow(text: string, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url: PAGE_URL,
		processed: false,
		triage: { type: "news", model: "fake-triage" },
		sourceDate: new Date("2025-06-01T00:00:00.000Z"),
		rawPayload: {
			channelName: "news",
			text,
			messageId: "m1",
			messageIds: ["m1"],
			shares: 1,
			embeds: [],
		},
		...fields,
	};
}

/** Deps whose page answers `page.current`, which a test may change. */
function setup(first: SourceContent) {
	const page = { current: first };
	const fake = fakeDeps({
		answer: (prompt) => ({
			items: promptItems(prompt).map((item) => ({
				id: item.id,
				title: "Acme ships version 2",
				summary: "Acme released version 2 with a faster sync engine.",
				sourceName: "Acme Blog",
				category: "launch",
				sentiment: "neutral",
				whyItMatters: "Sync gets faster for every team on Acme.",
				keyTakeaways: ["Faster sync"],
				relatedTech: ["Acme"],
				topics: ["Sync"],
			})),
		}),
		content: () => page.current,
	});
	return { fake, page };
}

describe("a news page that could not be read", () => {
	test("waits for a later run and is written once the page loads", async () => {
		const { fake, page } = setup(failedPage());
		const row = fake.RawSource.seed(newsRow(PAGE_URL));

		const first = await runNews(fake.deps);

		expect(first).toMatchObject({ errors: 1, skipped: 0, calls: 0 });
		// Read once in this run, not again before the next one.
		expect(fake.fetched).toEqual([PAGE_URL]);
		expect(fake.RawSource.byId(row)).toMatchObject({
			attempts: 1,
			lastError: "news: page unreadable and no shared context (timeout)",
			processed: false,
			triage: { type: "news" },
		});

		page.current = okPage(PAGE_URL, "Acme released version 2. ");
		const second = await runNews(fake.deps);

		expect(second).toMatchObject({ written: 1, errors: 0 });
		expect(fake.RawSource.byId(row)).toMatchObject({
			attempts: 0,
			processed: true,
		});
	});

	test("is given up after the third failed run", async () => {
		const { fake } = setup(failedPage());
		const row = fake.RawSource.seed(newsRow(PAGE_URL));

		await runNews(fake.deps);
		await runNews(fake.deps);
		await runNews(fake.deps);

		expect(fake.RawSource.byId(row)).toMatchObject({
			attempts: 3,
			processed: true,
			triage: { type: "skip" },
		});
		expect(await runNews(fake.deps)).toMatchObject({ items: 0 });
		expect(fake.prompts).toEqual([]);
	});

	test("does not hold up the other rows of its batch", async () => {
		const { fake } = setup(failedPage());
		const slow = fake.RawSource.seed(newsRow(PAGE_URL));
		const shared = fake.RawSource.seed(
			newsRow("https://x.com/acme/status/1", {
				url: "https://x.com/acme/status/1",
				rawPayload: {
					channelName: "news",
					embeds: [{ title: "Acme", description: "Version 2 is out today." }],
					messageId: "m2",
					text: "https://x.com/acme/status/1",
				},
			})
		);

		expect(await runNews(fake.deps)).toMatchObject({ written: 1, errors: 1 });
		expect(fake.RawSource.byId(slow)?.processed).toBeFalse();
		expect(fake.RawSource.byId(shared)?.processed).toBeTrue();
	});

	test("costs no attempt when a limit lifts by itself", async () => {
		const { fake } = setup(failedPage({ retryLater: true }));
		const row = fake.RawSource.seed(newsRow(PAGE_URL));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ deferred: 1, errors: 0, skipped: 0 });
		expect(fake.RawSource.byId(row)?.attempts).toBeUndefined();
		expect(fake.RawSource.byId(row)?.processed).toBeFalse();
	});

	test("still becomes a story from the text shared with the link", async () => {
		const { fake } = setup(failedPage());
		const row = fake.RawSource.seed(
			newsRow(`Acme released version 2 of its sync engine today ${PAGE_URL}`)
		);

		expect(await runNews(fake.deps)).toMatchObject({ written: 1, errors: 0 });
		expect(fake.RawSource.byId(row)?.processed).toBeTrue();
	});

	test("is skipped at once when the link is dead", async () => {
		const { fake } = setup(failedPage({ state: "dead", error: "HTTP 404" }));
		const row = fake.RawSource.seed(newsRow(PAGE_URL));

		expect(await runNews(fake.deps)).toMatchObject({ skipped: 1, errors: 0 });
		expect(fake.RawSource.byId(row)).toMatchObject({
			processed: true,
			triage: { type: "skip", skipReason: "no readable text" },
		});
	});
});
