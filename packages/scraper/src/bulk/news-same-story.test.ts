import { describe, expect, test } from "bun:test";
import { type Doc, fakeDeps, okPage, promptItems } from "./fake-store.ts";
import { runNews } from "./news.ts";

function newsRow(url: string): Doc {
	return {
		kind: "discord",
		processed: false,
		rawPayload: { channelName: "news", embeds: [], messageId: url, text: url },
		sourceDate: new Date("2025-06-01T00:00:00.000Z"),
		triage: { model: "fake-triage", type: "news" },
		url,
	};
}

/** Every page tells the same story. */
function setup() {
	return fakeDeps({
		answer: (prompt) => ({
			items: promptItems(prompt).map(({ id }) => ({
				category: "launch",
				id,
				keyTakeaways: ["Faster sync"],
				relatedTech: ["Acme"],
				sentiment: "neutral",
				sourceName: "Some Blog",
				summary: "Acme released version 2 with a faster sync engine.",
				title: "Acme ships version 2",
				topics: ["Sync"],
				whyItMatters: "Sync gets faster for every team on Acme.",
			})),
		}),
		content: (url) => okPage(url, "Acme released version 2. "),
	});
}

describe("one story, several outlets", () => {
	test("the same story in two batches at the same time is written once", async () => {
		const fake = setup();
		fake.deps.outlets = {
			// Slow, so the second batch looks while the first one still writes.
			brandIdFor: () =>
				new Promise((resolve) => {
					setTimeout(() => resolve("brand-blog"), 5);
				}),
			outletFor: () => Promise.reject(new Error("not used")),
			refFor: () => Promise.reject(new Error("not used")),
		};
		for (let blog = 0; blog < 6; blog++) {
			fake.RawSource.seed(newsRow(`https://blog${blog}.dev/post`));
		}

		const result = await runNews(fake.deps, { concurrency: 2 });

		expect(result).toMatchObject({ calls: 2, written: 1, linked: 5 });
		expect(fake.News.docs).toHaveLength(1);
		expect(fake.News.docs[0]?.extraSources).toHaveLength(5);
	});

	test("a link already listed as another outlet of a story is linked without a call", async () => {
		const fake = setup();
		const existing = fake.News.seed({
			sourceUrl: "https://acme.dev/post",
			extraSources: [{ name: "Other", url: "https://www.other.dev/acme-2/" }],
		});
		const row = fake.RawSource.seed(newsRow("https://other.dev/acme-2"));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ calls: 0, linked: 1, written: 0 });
		expect(fake.News.docs).toHaveLength(1);
		expect(fake.RawSource.byId(row)).toMatchObject({
			newsId: existing,
			processed: true,
		});
	});
});
