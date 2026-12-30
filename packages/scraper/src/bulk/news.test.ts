import { describe, expect, test } from "bun:test";
import type { SourceContent } from "./content.ts";
import { StageLimitError } from "./deps.ts";
import {
	type Doc,
	FakeLimitError,
	FIXED_NOW,
	fakeDeps,
	okPage,
	promptItems,
} from "./fake-store.ts";
import { runNews } from "./news.ts";
import type { NewsImageDeps } from "./news-image.ts";

const SHARED_AT = new Date("2025-06-01T00:00:00.000Z");

function newsRow(url: string, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url,
		processed: false,
		triage: { type: "news", model: "fake-triage" },
		sourceDate: SHARED_AT,
		rawPayload: {
			channelName: "news",
			text: url,
			messageId: `m-${url}`,
			messageIds: [`m-${url}`],
			shares: 1,
			embeds: [],
		},
		...fields,
	};
}

function story(overrides: Doc = {}): Doc {
	return {
		title: "Acme ships version 2",
		summary: "Acme released version 2 with a faster sync engine.",
		sourceName: "Acme Blog",
		category: "launch",
		sentiment: "neutral",
		whyItMatters: "Sync gets faster for every team on Acme.",
		keyTakeaways: ["Faster sync"],
		relatedTech: ["Acme"],
		topics: ["Sync"],
		...overrides,
	};
}

/** Answers prompt items by URL; null leaves the item out of the answer. */
function answerByUrl(table: Record<string, Doc | null> = {}) {
	return (prompt: string) => ({
		items: promptItems(prompt).flatMap((item) => {
			const answer = table[item.url];
			return answer === null ? [] : [{ id: item.id, ...(answer ?? story()) }];
		}),
	});
}

/** A page that loaded and has no text. */
const EMPTY_PAGE = (url: string): SourceContent => ({
	state: "ok",
	url,
	text: "",
	meta: {},
});

function setup(
	table: Record<string, Doc | null> = {},
	pages: Record<string, SourceContent> = {}
) {
	return fakeDeps({
		answer: answerByUrl(table),
		content: (url) => pages[url] ?? okPage(url, "Acme released version 2. "),
	});
}

function rows(count: number): Doc[] {
	return Array.from({ length: count }, (_, index) =>
		newsRow(`https://blog${index}.dev/post`, {
			sourceDate: new Date(SHARED_AT.getTime() + index * 1000),
		})
	);
}

describe("news stage", () => {
	test("writes a published story for each readable row and links the row to it", async () => {
		const fake = setup();
		const blog = fake.RawSource.seed(
			newsRow("https://blog.dev/launch", { attempts: 1, lastError: "x" })
		);
		const post = fake.RawSource.seed(
			newsRow("https://x.com/acme/status/1", {
				kind: "telegram",
				sourceDate: undefined,
				rawPayload: {
					channelName: "news",
					text: "https://x.com/acme/status/1",
					messageId: "t1",
					embeds: [
						{ title: "Acme on X", description: "Version 2 is out today." },
					],
				},
			})
		);

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ items: 2, calls: 1, written: 2, errors: 0 });
		// x.com pages are not fetched: the embed is the text.
		expect(fake.fetched).toEqual(["https://blog.dev/launch"]);
		const [asked] = fake.prompts;
		expect(asked?.model).toBe("fake-extract");
		const items = promptItems(asked?.prompt ?? "");
		// A row without a share date sorts first, as a missing value does in MongoDB.
		expect(items[1]).toMatchObject({
			url: "https://blog.dev/launch",
			shared: "2025-06-01",
			pageTitle: "Title of https://blog.dev/launch",
		});
		expect(String(items[1]?.pageText)).toStartWith(
			"About https://blog.dev/launch\nAcme released version 2."
		);
		expect(items[0]?.pageText).toBeUndefined();
		expect(items[0]?.embeds).toEqual([
			{ title: "Acme on X", description: "Version 2 is out today." },
		]);

		const written = fake.News.one({ sourceUrl: "https://blog.dev/launch" });
		expect(written).toMatchObject({
			title: "Acme ships version 2",
			sourceName: "Acme Blog",
			category: "launch",
			topics: ["sync"],
			status: "published",
			postedAt: SHARED_AT,
			ingestedAt: FIXED_NOW,
			source: { kind: "discord", ref: "m-https://blog.dev/launch" },
			aiProcessed: true,
			aiModel: "fake-extract",
			aiProcessedAt: FIXED_NOW,
		});
		const fromX = fake.News.one({ sourceUrl: "https://x.com/acme/status/1" });
		expect(fromX).toMatchObject({
			postedAt: FIXED_NOW,
			source: { kind: "telegram", ref: "t1" },
		});
		const blogRow = fake.RawSource.byId(blog) as Doc;
		expect(blogRow).toMatchObject({
			newsId: written?._id,
			processed: true,
			attempts: 0,
		});
		expect(blogRow.lastError).toBeUndefined();
		expect(fake.RawSource.byId(post)?.newsId).toBe(fromX?._id);
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "done",
			stage: "news",
			extractedCount: 2,
		});
	});

	test("a story already written is linked without a call; a URL shared twice is written once", async () => {
		const fake = setup();
		const existing = fake.News.seed({
			sourceUrl: "https://www.known.dev/story/",
		});
		const known = fake.RawSource.seed(newsRow("https://known.dev/story"));
		fake.RawSource.seed(newsRow("https://twice.dev/post"));
		const second = fake.RawSource.seed(
			newsRow("https://twice.dev/post", { kind: "telegram" })
		);

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ linked: 1, written: 1, deferred: 1 });
		expect(fake.RawSource.byId(known)).toMatchObject({
			newsId: existing,
			processed: true,
		});
		expect(fake.prompts).toHaveLength(1);
		expect(
			promptItems(fake.prompts[0]?.prompt ?? "").map((item) => item.url)
		).toEqual(["https://twice.dev/post"]);
		expect(fake.News.docs).toHaveLength(2);
		// The second share waits for the next run, which links it.
		expect(fake.RawSource.byId(second)?.processed).toBeFalse();
		const again = await runNews(fake.deps);
		expect(again).toMatchObject({ items: 1, linked: 1, calls: 0 });
		expect(fake.RawSource.byId(second)?.processed).toBeTrue();
	});

	test("every written story carries its canonical URL as a unique key", async () => {
		const fake = setup();
		fake.RawSource.seed(newsRow("https://www.keyed.dev/post/?utm_source=x"));
		await runNews(fake.deps);
		expect(fake.News.docs[0]?.sourceKey).toBe("https://keyed.dev/post");
	});

	test("a written story carries the profile of its outlet; no outlet still writes it", async () => {
		const fake = setup({
			"https://nobody.dev/post": story({
				title: "Nobody opens a bakery",
				summary: "A bakery opens in town with fresh bread every morning.",
				sourceName: "Nobody",
			}),
		});
		const asked: string[][] = [];
		fake.deps.outlets = {
			brandIdFor: (url, name) => {
				asked.push([url, name]);
				return Promise.resolve(url.includes("acme") ? "brand-acme" : undefined);
			},
			outletFor: () => Promise.reject(new Error("not used")),
			refFor: () => Promise.reject(new Error("not used")),
		};
		fake.RawSource.seed(newsRow("https://acme.dev/post"));
		fake.RawSource.seed(newsRow("https://nobody.dev/post"));
		await runNews(fake.deps);
		const byUrl = (url: string) => fake.News.one({ sourceUrl: url });
		expect(byUrl("https://acme.dev/post")?.brandId).toBe("brand-acme");
		expect(byUrl("https://nobody.dev/post")).toBeDefined();
		expect(byUrl("https://nobody.dev/post")?.brandId).toBeUndefined();
		expect(asked).toContainEqual(["https://acme.dev/post", "Acme Blog"]);
	});

	test("the same story from a second outlet is listed on the first", async () => {
		const fake = setup({
			"https://other.dev/news/acme-2": story({ sourceName: "Other News" }),
		});
		const first = fake.RawSource.seed(newsRow("https://acme.dev/post"));
		const second = fake.RawSource.seed(
			newsRow("https://other.dev/news/acme-2")
		);

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ written: 1, linked: 1, errors: 0 });
		expect(fake.News.docs).toHaveLength(1);
		const kept = fake.News.docs[0];
		expect(kept?.extraSources).toEqual([
			{
				url: "https://other.dev/news/acme-2",
				name: "Other News",
				postedAt: SHARED_AT,
			},
		]);
		expect(fake.RawSource.byId(second)?.newsId).toBe(
			fake.RawSource.byId(first)?.newsId
		);
	});

	test("a story another run wrote meanwhile is linked, not written twice", async () => {
		const url = "https://race.dev/post";
		let other: string | undefined;
		const fake = fakeDeps({
			// The other run writes the same story while this run waits on the model.
			answer: (prompt) => {
				other = fake.News.seed({ sourceUrl: url, sourceKey: url, title: "x" });
				return answerByUrl()(prompt);
			},
			content: (page) => okPage(page, "Acme released version 2. "),
		});
		const row = fake.RawSource.seed(newsRow(url));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ written: 0, linked: 1, errors: 0 });
		expect(fake.News.docs).toHaveLength(1);
		expect(fake.RawSource.byId(row)).toMatchObject({
			newsId: other,
			processed: true,
		});
	});

	test("a page that loads and is empty is skipped at once without a call", async () => {
		const fake = setup({}, { "https://empty.dev/post": EMPTY_PAGE("x") });
		const empty = fake.RawSource.seed(newsRow("https://empty.dev/post"));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ skipped: 1, calls: 0 });
		expect(fake.prompts).toEqual([]);
		expect(fake.RawSource.byId(empty)).toMatchObject({
			triage: { type: "skip", skipReason: "no readable text" },
			processed: true,
			attempts: 0,
		});
	});

	test("skips the model declines; missing or broken answers count an attempt", async () => {
		const fake = setup({
			"https://paywall.dev/post": { skip: true, reason: "paywalled page" },
			"https://left-out.dev/post": null,
			"https://broken.dev/post": story({ category: "gossip" }),
		});
		const paywall = fake.RawSource.seed(newsRow("https://paywall.dev/post"));
		const leftOut = fake.RawSource.seed(
			newsRow("https://left-out.dev/post", { attempts: 2 })
		);
		const broken = fake.RawSource.seed(newsRow("https://broken.dev/post"));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ skipped: 1, missing: 2, written: 0 });
		expect(fake.RawSource.byId(paywall)).toMatchObject({
			triage: { type: "skip", skipReason: "paywalled page" },
			processed: true,
		});
		expect(fake.RawSource.byId(leftOut)).toMatchObject({
			attempts: 3,
			failed: false,
			processed: true,
			triage: {
				type: "skip",
				skipReason: "the model gave no news answer (gave up after 3 tries)",
			},
			lastError: "news: no answer for this item",
		});
		expect(fake.RawSource.byId(broken)).toMatchObject({
			attempts: 1,
			failed: false,
			processed: false,
		});
		expect(fake.News.docs).toEqual([]);
	});

	test("a failed call counts an attempt on the readable rows of its batch only", async () => {
		const fake = fakeDeps({
			answer: () => {
				throw new Error("bad json");
			},
			content: (url) =>
				url.includes("empty") ? EMPTY_PAGE(url) : okPage(url, "Story text. "),
		});
		const readable = fake.RawSource.seed(newsRow("https://story.dev/post"));
		const empty = fake.RawSource.seed(newsRow("https://empty.dev/post"));

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ errors: 1, skipped: 1, written: 0 });
		expect(fake.RawSource.byId(readable)).toMatchObject({
			attempts: 1,
			lastError: "news: bad json",
			processed: false,
		});
		expect(fake.RawSource.byId(empty)?.attempts).toBe(0);
		expect(fake.lines).toContain("news: batch failed: bad json");
		expect(fake.ScrapeJob.all()[0]?.status).toBe("done");
	});

	test("a batch that breaks while it is read counts an attempt on every row", async () => {
		const fake = fakeDeps({
			answer: answerByUrl(),
			content: (url) => {
				if (url.includes("blog1")) {
					throw new Error("socket hang up");
				}
				return okPage(url);
			},
		});
		for (const row of rows(3)) {
			fake.RawSource.seed(row);
		}

		const result = await runNews(fake.deps);

		expect(result).toMatchObject({ errors: 1, written: 0, calls: 0 });
		for (const row of fake.RawSource.docs) {
			expect(row).toMatchObject({
				attempts: 1,
				lastError: "news: socket hang up",
			});
		}
	});

	test("batch size stays between 4 and 6 items per call", async () => {
		const sizes = async (batchSize?: number) => {
			const fake = setup();
			for (const row of rows(13)) {
				fake.RawSource.seed(row);
			}
			await runNews(fake.deps, { batchSize, concurrency: 1 });
			return fake.prompts.map(({ prompt }) => promptItems(prompt).length);
		};
		expect(await sizes()).toEqual([5, 5, 3]);
		expect(await sizes(1)).toEqual([4, 4, 4, 1]);
		expect(await sizes(10)).toEqual([6, 6, 1]);
	});

	test("a new story gets its picture; a picture failure never blocks it", async () => {
		const noPicture: NewsImageDeps = {
			fetchHtml: (url) => Promise.resolve({ html: "<title>t</title>", url }),
			fetchBytes: () => Promise.reject(new Error("unused")),
			upload: () => Promise.reject(new Error("unused")),
			countOrigin: () => Promise.resolve(0),
			markSiteDefault: () => Promise.resolve(),
		};
		const fake = setup();
		fake.deps.newsImages = noPicture;
		fake.RawSource.seed(newsRow("https://blog.dev/launch"));
		await runNews(fake.deps);
		expect(fake.News.docs[0]).toMatchObject({
			imageSkip: "no-image",
			imageCheckedAt: FIXED_NOW,
		});

		const broken = setup();
		broken.deps.newsImages = {
			...noPicture,
			fetchHtml: () => Promise.reject(new Error("image host down")),
		};
		const brokenUpdate = broken.News.updateOne.bind(broken.News);
		broken.News.updateOne = (filter, update) =>
			filter._id
				? Promise.reject(new Error("db down"))
				: brokenUpdate(filter, update);
		const rowId = broken.RawSource.seed(newsRow("https://blog.dev/launch"));
		const result = await runNews(broken.deps);
		expect(result).toMatchObject({ written: 1, errors: 0 });
		expect(broken.RawSource.byId(rowId)?.processed).toBeTrue();
		expect(
			broken.lines.some((line) => line.startsWith("news: no picture for"))
		).toBeTrue();
	});

	test("a subscription limit fails the job with its retry time and leaves rows alone", async () => {
		const limit = new FakeLimitError();
		const fake = fakeDeps({
			answer: () => {
				throw limit;
			},
		});
		const rowId = fake.RawSource.seed(newsRow("https://blog.dev/launch"));

		const error = await runNews(fake.deps).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(StageLimitError);
		expect((error as StageLimitError).retryAt).toEqual(limit.retryAt);
		expect(fake.RawSource.byId(rowId)?.attempts).toBeUndefined();
		expect(fake.News.docs).toEqual([]);
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "failed",
			retryAt: limit.retryAt,
		});
	});

	test("only news rows still waiting are read, narrowed by kind and limit", async () => {
		const fake = setup();
		fake.RawSource.seed(
			newsRow("https://catalog.dev", { triage: { type: "catalog" } })
		);
		fake.RawSource.seed(newsRow("https://done.dev/post", { processed: true }));
		fake.RawSource.seed(newsRow("https://failed.dev/post", { failed: true }));
		fake.RawSource.seed(
			newsRow("https://new.dev/post", {
				kind: "telegram",
				sourceDate: new Date("2026-01-01T00:00:00.000Z"),
			})
		);
		fake.RawSource.seed(newsRow("https://old.dev/post", { kind: "telegram" }));
		fake.RawSource.seed(newsRow("https://chat.dev/post"));

		const result = await runNews(fake.deps, { kinds: ["telegram"], limit: 1 });

		expect(result.items).toBe(1);
		expect(fake.fetched).toEqual(["https://old.dev/post"]);
	});

	test("without a Claude login nothing is read", async () => {
		const fake = setup();
		fake.deps.ai.requireLogin = () => {
			throw new Error("no Claude login");
		};
		await expect(runNews(fake.deps)).rejects.toThrow("no Claude login");
		expect(fake.counters.connects).toBe(0);
		expect(fake.ScrapeJob.all()).toEqual([]);
	});
});
