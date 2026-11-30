import { describe, expect, test } from "bun:test";
import type { SourceContent } from "./content.ts";
import type { CoverServices } from "./covers.ts";
import { StageLimitError, type WrittenEntry } from "./deps.ts";
import { runExtract } from "./extract.ts";
import {
	type Doc,
	FakeLimitError,
	FIXED_NOW,
	fakeDeps,
	okPage,
} from "./fake-store.ts";

const URL_LINE_RE = /^URL: (\S+)/;
const SUFFIXED_SLUG_RE = /^acme-[0-9a-z]+$/;
const SHARED_AT = new Date("2025-03-01T00:00:00.000Z");

function catalogRow(url: string, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url,
		processed: false,
		triage: { type: "catalog", kind: "tool", model: "fake-triage" },
		sourceDate: SHARED_AT,
		rawPayload: {
			channelName: "tools",
			text: url,
			messageId: `m-${url}`,
			messageIds: [`m-${url}`],
			shares: 1,
			embeds: [],
		},
		...fields,
	};
}

function product(overrides: Doc = {}): Doc {
	return {
		verdict: "entry",
		kind: "tool",
		name: "Acme",
		tagline: "Deploy previews for every pull request",
		description: "Acme builds a preview deployment for each pull request.",
		homepageUrl: "https://acme.dev",
		pricing: "freemium",
		categories: ["devops", "Developer Tools"],
		tags: ["Preview Deploys"],
		confidence: 0.9,
		...overrides,
	};
}

/** Answers by the URL line of the extract prompt. */
function answerByUrl(table: Record<string, Doc | Error>) {
	return (prompt: string) => {
		const url = URL_LINE_RE.exec(prompt)?.[1] ?? "";
		const answer = table[url] ?? product();
		if (answer instanceof Error) {
			throw answer;
		}
		return answer;
	};
}

function unreadable(url: string, error = "timeout"): SourceContent {
	return { state: "unreadable", url, text: "", meta: {}, error };
}

function setup(
	table: Record<string, Doc | Error> = {},
	pages: Record<string, SourceContent> = {}
) {
	return fakeDeps({
		answer: answerByUrl(table),
		content: (url) => pages[url] ?? okPage(url),
	});
}

function fakeCovers(): { closes: number[]; services: CoverServices } {
	const closes: number[] = [];
	const services: CoverServices = {
		browser: () => Promise.resolve(null),
		checkUrl: () => Promise.resolve(true),
		close: () => {
			closes.push(1);
			return Promise.resolve();
		},
		fetchContent: (url) => Promise.resolve(okPage(url)),
		fetchHtml: (url) => Promise.resolve({ html: "", url }),
		fetchImage: () => Promise.reject(new Error("no image")),
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		upload: () => Promise.reject(new Error("no upload")),
	};
	return { closes, services };
}

describe("extract stage", () => {
	test("writes a complete published entry and marks the row extracted", async () => {
		const fake = setup(
			{},
			{
				"https://acme.dev": {
					...okPage("https://acme.dev", "Acme preview deployments. "),
					image: "https://acme.dev/og.png",
				},
			}
		);
		const written: WrittenEntry[] = [];
		fake.deps.onEntryWritten = (entry) => {
			written.push(entry);
			return Promise.resolve();
		};
		const rowId = fake.RawSource.seed(
			catalogRow("https://acme.dev", { attempts: 1, lastError: "timeout" })
		);

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({
			items: 1,
			calls: 1,
			written: 1,
			published: 1,
			drafts: 0,
			errors: 0,
		});
		const [asked] = fake.prompts;
		expect(asked?.model).toBe("fake-extract");
		expect(asked?.prompt).toContain("Kind hint: tool");
		expect(asked?.prompt).toContain("Acme preview deployments.");
		expect(fake.Entry.docs).toHaveLength(1);
		const entry = fake.Entry.docs[0] as Doc;
		expect(entry).toMatchObject({
			kind: "tool",
			slug: "acme",
			name: "Acme",
			tagline: "Deploy previews for every pull request",
			homepageUrl: "https://acme.dev",
			pricing: "freemium",
			categories: ["DevOps and Cloud", "Developer Tools"],
			status: "published",
			source: { kind: "discord", ref: "m-https://acme.dev" },
			aiProcessed: true,
			aiModel: "fake-extract",
			aiProcessedAt: FIXED_NOW,
			publishedAt: FIXED_NOW,
			sharedAt: SHARED_AT,
			ogImage: "https://acme.dev/og.png",
			screenshots: ["https://acme.dev/og.png"],
			coverSource: "pending",
		});
		expect(entry.componentSlug).toBeUndefined();
		const row = fake.RawSource.byId(rowId) as Doc;
		expect(row).toMatchObject({
			entryId: entry._id,
			processed: true,
			attempts: 0,
			triage: { type: "catalog", kind: "tool" },
		});
		expect(row.lastError).toBeUndefined();
		expect(written).toEqual([
			{
				_id: entry._id,
				kind: "tool",
				name: "Acme",
				tagline: "Deploy previews for every pull request",
				description: "Acme builds a preview deployment for each pull request.",
				categories: ["DevOps and Cloud", "Developer Tools"],
				tags: entry.tags as string[],
			},
		]);
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "done",
			stage: "extract",
			extractedCount: 1,
			stats: { extract: { written: 1 } },
		});
	});

	test("a low confidence answer or an unreadable page gives a draft", async () => {
		const fake = setup(
			{
				"https://unsure.dev": product({
					name: "Unsure",
					homepageUrl: "https://unsure.dev",
					confidence: 0.4,
				}),
				"https://walled.dev": product({
					name: "Walled",
					homepageUrl: "https://walled.dev",
				}),
			},
			{
				"https://walled.dev": unreadable("https://walled.dev", "403"),
			}
		);
		fake.RawSource.seed(catalogRow("https://unsure.dev"));
		fake.RawSource.seed(
			catalogRow("https://walled.dev", {
				rawPayload: {
					channelName: "tools",
					text: "",
					embeds: [{ title: "Walled: a deploy tool" }],
				},
			})
		);

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ written: 2, drafts: 2, published: 0 });
		for (const entry of fake.Entry.docs) {
			expect(entry.status).toBe("draft");
			expect(entry.publishedAt).toBeUndefined();
		}
		const walled = fake.prompts.find((asked) =>
			asked.prompt.startsWith("URL: https://walled.dev")
		);
		expect(walled?.prompt).toContain("The page could not be fetched");
	});

	test("a row of a known entry is linked without a call, before or after the fetch", async () => {
		const fake = setup(
			{},
			{
				"https://acme.link/go": {
					...okPage("https://acme.dev"),
					url: "https://acme.dev",
				},
			}
		);
		const existing = fake.Entry.seed({
			kind: "tool",
			slug: "acme",
			homepageUrl: "https://www.acme.dev/",
			status: "published",
			aiProcessed: true,
		});
		const direct = fake.RawSource.seed(catalogRow("https://acme.dev"));
		const redirected = fake.RawSource.seed(catalogRow("https://acme.link/go"));

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ linked: 2, written: 0, calls: 0 });
		expect(fake.prompts).toEqual([]);
		expect(fake.fetched).toEqual(["https://acme.link/go"]);
		for (const id of [direct, redirected]) {
			expect(fake.RawSource.byId(id)).toMatchObject({
				entryId: existing,
				processed: true,
				attempts: 0,
			});
		}
		expect(fake.Entry.docs).toHaveLength(1);
	});

	test("a bare draft of the old path is upgraded in place", async () => {
		const fake = setup();
		const draft = fake.Entry.seed({
			kind: "tool",
			slug: "acme-dev",
			name: "acme.dev",
			homepageUrl: "https://acme.dev",
			status: "draft",
			source: { kind: "discord" },
		});
		const rowId = fake.RawSource.seed(catalogRow("https://acme.dev"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ written: 1, upgraded: 1, linked: 0 });
		expect(fake.Entry.docs).toHaveLength(1);
		expect(fake.Entry.byId(draft)).toMatchObject({
			slug: "acme",
			name: "Acme",
			status: "published",
			aiProcessed: true,
		});
		expect(fake.RawSource.byId(rowId)?.entryId).toBe(draft);
	});

	test("an upgrade whose new slug is taken keeps the old slug", async () => {
		const fake = setup();
		fake.Entry.seed({
			kind: "tool",
			slug: "acme",
			homepageUrl: "https://another-acme.dev",
			status: "published",
			aiProcessed: true,
		});
		const draft = fake.Entry.seed({
			kind: "tool",
			slug: "acme-dev",
			homepageUrl: "https://acme.dev",
			status: "draft",
			source: { kind: "telegram" },
		});
		fake.RawSource.seed(catalogRow("https://acme.dev"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ upgraded: 1, errors: 0 });
		expect(fake.Entry.byId(draft)).toMatchObject({
			slug: "acme-dev",
			name: "Acme",
			aiProcessed: true,
		});
	});

	test("a new entry whose slug is taken gets a suffix", async () => {
		const fake = setup();
		fake.Entry.seed({
			kind: "tool",
			slug: "acme",
			homepageUrl: "https://another-acme.dev",
			status: "published",
			aiProcessed: true,
		});
		fake.RawSource.seed(catalogRow("https://acme.dev"));

		await runExtract(fake.deps);

		const created = fake.Entry.one({ homepageUrl: "https://acme.dev" });
		expect(created?.slug).toMatch(SUFFIXED_SLUG_RE);
	});

	test("a kind the model corrects is written and recorded on the row", async () => {
		const fake = setup({
			"https://acme.dev": product({
				kind: "component",
				kindCorrection: "it is a single UI component",
			}),
		});
		const rowId = fake.RawSource.seed(catalogRow("https://acme.dev"));

		const result = await runExtract(fake.deps);

		expect(result.kindCorrected).toBe(1);
		const entry = fake.Entry.docs[0] as Doc;
		expect(entry).toMatchObject({ kind: "component", componentSlug: "acme" });
		expect(fake.RawSource.byId(rowId)?.triage).toMatchObject({
			kind: "component",
			kindCorrection: "it is a single UI component",
		});
		expect(
			fake.lines.some((line) =>
				line.startsWith("extract: kind tool -> component")
			)
		).toBeTrue();
	});

	test("dead pages are skipped; a dead verdict on an unreadable page is retried", async () => {
		const fake = setup(
			{
				"https://gone.dev": product({ verdict: "dead" }),
				"https://walled.dev": product({ verdict: "dead" }),
			},
			{
				"https://parked.dev": {
					state: "dead",
					url: "https://parked.dev",
					text: "",
					meta: {},
				},
				"https://walled.dev": unreadable("https://walled.dev", "403"),
			}
		);
		const parked = fake.RawSource.seed(catalogRow("https://parked.dev"));
		const gone = fake.RawSource.seed(catalogRow("https://gone.dev"));
		const walled = fake.RawSource.seed(
			catalogRow("https://walled.dev", {
				rawPayload: {
					channelName: "tools",
					text: "Walled is a hosted deploy tool for teams",
					embeds: [],
				},
			})
		);

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ dead: 2, errors: 1, written: 0 });
		for (const id of [parked, gone]) {
			expect(fake.RawSource.byId(id)).toMatchObject({
				triage: { type: "skip", skipReason: "dead link" },
				processed: true,
				attempts: 0,
			});
		}
		expect(
			fake.prompts.map((asked) => URL_LINE_RE.exec(asked.prompt)?.[1])
		).toEqual(["https://gone.dev", "https://walled.dev"]);
		const retried = fake.RawSource.byId(walled) as Doc;
		expect(retried).toMatchObject({
			attempts: 1,
			failed: false,
			triage: { type: "catalog" },
			processed: false,
		});
		expect(retried.lastError).toStartWith("extract: page unreadable (403)");
	});

	test("an unreadable page with nothing shared is retried later without a call", async () => {
		const fake = setup(
			{},
			{ "https://slow.dev": unreadable("https://slow.dev") }
		);
		const rowId = fake.RawSource.seed(catalogRow("https://slow.dev"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ errors: 1, calls: 0 });
		expect(fake.prompts).toEqual([]);
		expect(fake.RawSource.byId(rowId)).toMatchObject({
			attempts: 1,
			lastError: "extract: page unreadable and no shared context (timeout)",
			processed: false,
		});
	});

	test("an article is handed to the news stage", async () => {
		const fake = setup({
			"https://blog.dev/post": product({ verdict: "news" }),
		});
		const rowId = fake.RawSource.seed(
			catalogRow("https://blog.dev/post", { attempts: 1, lastError: "x" })
		);

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ toNews: 1, written: 0 });
		const row = fake.RawSource.byId(rowId) as Doc;
		expect(row).toMatchObject({
			processed: false,
			attempts: 0,
			triage: {
				type: "news",
				kindCorrection: "extract found an article, not a product",
			},
		});
		expect((row.triage as Doc).kind).toBeUndefined();
		expect(row.lastError).toBeUndefined();
		expect(fake.Entry.docs).toEqual([]);
	});

	test("an answer without a name or a failed write counts an attempt and the stage goes on", async () => {
		const fake = setup({
			"https://nameless.dev": product({ name: "  " }),
			"https://acme.dev": product(),
			"https://broken.dev": product({ name: "Broken" }),
		});
		const nameless = fake.RawSource.seed(catalogRow("https://nameless.dev"));
		const broken = fake.RawSource.seed(
			catalogRow("https://broken.dev", { attempts: 2 })
		);
		const acme = fake.RawSource.seed(catalogRow("https://acme.dev"));
		const create = fake.Entry.create.bind(fake.Entry);
		fake.Entry.create = (doc: Doc) =>
			doc.name === "Broken"
				? Promise.reject(new Error("disk full"))
				: create(doc);

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ errors: 2, written: 1 });
		expect(fake.RawSource.byId(nameless)).toMatchObject({ attempts: 1 });
		expect(String(fake.RawSource.byId(nameless)?.lastError)).toContain(
			"answer had no product name"
		);
		expect(fake.RawSource.byId(broken)).toMatchObject({
			attempts: 3,
			failed: true,
			lastError: "extract: disk full",
		});
		expect(fake.RawSource.byId(acme)?.processed).toBeTrue();
		expect(fake.ScrapeJob.all()[0]?.status).toBe("done");
	});

	test("two shares of one product write one entry", async () => {
		const run = async (concurrency: number) => {
			const fake = setup();
			const first = fake.RawSource.seed(catalogRow("https://acme.dev"));
			const second = fake.RawSource.seed(
				catalogRow("https://acme.dev", { kind: "telegram" })
			);
			const result = await runExtract(fake.deps, { concurrency });
			return { fake, first, second, result };
		};

		const oneLane = await run(1);
		expect(oneLane.result).toMatchObject({ written: 1, linked: 1 });
		expect(oneLane.fake.Entry.docs).toHaveLength(1);
		const entryId = oneLane.fake.Entry.docs[0]?._id;
		expect(oneLane.fake.RawSource.byId(oneLane.second)?.entryId).toBe(entryId);

		// In parallel the second waits for a later run instead of racing.
		const twoLanes = await run(2);
		expect(twoLanes.result).toMatchObject({ written: 1, deferred: 1 });
		expect(twoLanes.fake.Entry.docs).toHaveLength(1);
		expect(twoLanes.fake.prompts).toHaveLength(1);
		const waiting = twoLanes.fake.RawSource.byId(twoLanes.second) as Doc;
		expect(waiting.processed).toBeFalse();
		expect(waiting.attempts).toBeUndefined();
	});

	test("model URLs must pass the public guard; brand lookups never fail the item", async () => {
		const fake = setup(
			{
				"https://github.com/acme/tool": product({
					homepageUrl: "https://github.com/acme/tool",
					docsUrl: "https://10.0.0.1/docs",
					repoUrl: "https://github.com/someone/else",
				}),
			},
			{
				"https://github.com/acme/tool": {
					...okPage("https://github.com/acme/tool"),
					github: {
						fullName: "Acme/Tool",
						htmlUrl: "https://github.com/Acme/Tool",
						homepage: "https://acme.dev",
						archived: false,
						topics: [],
					},
				},
			}
		);
		fake.deps.assertPublicUrl = (url) =>
			url.includes("10.0.0.1")
				? Promise.reject(new Error("private address"))
				: Promise.resolve();
		fake.deps.resolveBrandId = () => Promise.reject(new Error("brand db down"));
		fake.RawSource.seed(catalogRow("https://github.com/acme/tool"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ written: 1, errors: 0 });
		const entry = fake.Entry.docs[0] as Doc;
		expect(entry).toMatchObject({
			homepageUrl: "https://acme.dev",
			repoUrl: "https://github.com/acme/tool",
		});
		expect(entry.docsUrl).toBeUndefined();
		expect(entry.brandId).toBeUndefined();
	});

	test("a failing search index hook is logged and the entry still counts", async () => {
		const fake = setup();
		fake.deps.onEntryWritten = () => Promise.reject(new Error("index down"));
		fake.RawSource.seed(catalogRow("https://acme.dev"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ written: 1, errors: 0 });
		expect(fake.lines).toContain("extract: onEntryWritten failed: index down");
	});

	test("a subscription limit fails the job with its retry time and closes the cover browser", async () => {
		const limit = new FakeLimitError();
		const fake = setup({ "https://acme.dev": limit });
		const covers = fakeCovers();
		fake.deps.covers = covers.services;
		const rowId = fake.RawSource.seed(catalogRow("https://acme.dev"));

		const error = await runExtract(fake.deps).catch(
			(caught: unknown) => caught
		);

		expect(error).toBeInstanceOf(StageLimitError);
		expect((error as StageLimitError).retryAt).toEqual(limit.retryAt);
		expect(covers.closes).toHaveLength(1);
		expect(fake.RawSource.byId(rowId)?.attempts).toBeUndefined();
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "failed",
			retryAt: limit.retryAt,
		});
	});

	test("only catalog rows still waiting are read, narrowed by kind and limit", async () => {
		const fake = setup();
		fake.RawSource.seed(
			catalogRow("https://news.dev", { triage: { type: "news" } })
		);
		fake.RawSource.seed(catalogRow("https://done.dev", { processed: true }));
		fake.RawSource.seed(catalogRow("https://failed.dev", { failed: true }));
		fake.RawSource.seed(
			catalogRow("https://merged.dev", { mergedInto: "raw9" })
		);
		fake.RawSource.seed(
			catalogRow("https://old.dev", {
				kind: "telegram",
				sourceDate: new Date("2024-01-01T00:00:00.000Z"),
			})
		);
		fake.RawSource.seed(catalogRow("https://new.dev", { kind: "telegram" }));
		fake.RawSource.seed(catalogRow("https://chat.dev"));

		const result = await runExtract(fake.deps, {
			kinds: ["telegram"],
			limit: 1,
		});

		expect(result.items).toBe(1);
		expect(fake.fetched).toEqual(["https://old.dev"]);
	});
});
