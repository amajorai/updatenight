import { describe, expect, test } from "bun:test";
import type { CoverServices } from "./covers.ts";
import { StageLimitError, type WrittenEntry } from "./deps.ts";
import {
	catalogRow,
	product,
	SHARED_AT,
	setup,
	unreadable,
} from "./extract.fixtures.ts";
import { runExtract } from "./extract.ts";
import { type Doc, FakeLimitError, FIXED_NOW, okPage } from "./fake-store.ts";

const SUFFIXED_SLUG_RE = /^acme-[0-9a-z]+$/;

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

	test("a second repo of one website is its own entry; the same repo is linked", async () => {
		const page = (repo: string) => ({
			...okPage(repo),
			github: {
				fullName: repo.replace("https://github.com/", ""),
				htmlUrl: repo,
				homepage: "https://acme.dev",
				archived: false,
				topics: [],
			},
		});
		const one = "https://github.com/acme/one";
		const two = "https://github.com/acme/two";
		const moved = "https://github.com/acme/old-one";
		const fake = setup(
			{ [two]: product({ name: "Acme Two" }) },
			{ [two]: page(two), [moved]: page(one) }
		);
		const existing = fake.Entry.seed({
			kind: "tool",
			slug: "acme-one",
			homepageUrl: "https://acme.dev",
			repoUrl: one,
			status: "published",
			aiProcessed: true,
		});
		const second = fake.RawSource.seed(catalogRow(two));
		const renamed = fake.RawSource.seed(catalogRow(moved));

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ calls: 1, linked: 1, written: 1 });
		const created = fake.Entry.one({ repoUrl: two });
		expect(created?.name).toBe("Acme Two");
		expect(fake.RawSource.byId(second)?.entryId).toBe(created?._id);
		expect(fake.RawSource.byId(renamed)?.entryId).toBe(existing);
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
