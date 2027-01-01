import { describe, expect, test } from "bun:test";
import { fakePipelineDeps } from "../testing/pipeline-deps.ts";
import type { SourceContent } from "./content.ts";
import type { CaptureResult, CoverBrowser } from "./cover-browser.ts";
import { image, repoContent } from "./covers.fixtures.ts";
import { type CoverServices, resolveCover, saveCover } from "./covers.ts";
import type { FetchedImage } from "./guarded-fetch.ts";

interface FakeOptions {
	/** URLs whose first fetch fails before the fixture is served. */
	failOnce?: string[];
	html?: string;
	images?: Record<string, FetchedImage>;
	isDeadPicture?: CoverServices["isDeadPicture"];
	publicUrls?: (url: string) => boolean;
	repo?: SourceContent;
	shot?: CaptureResult | null;
	upload?: CoverServices["upload"];
}

function fakeServices(options: FakeOptions) {
	const uploads: string[] = [];
	const fetched: string[] = [];
	const captured: string[] = [];
	const browser: CoverBrowser | null =
		options.shot === null
			? null
			: {
					capture: (url) => {
						captured.push(url);
						return Promise.resolve(
							options.shot ?? {
								ok: true,
								jpeg: new Uint8Array([1, 2, 3]),
								finalUrl: url,
							}
						);
					},
					close: async () => undefined,
				};
	const services: CoverServices = {
		browser: async () => browser,
		checkUrl: async (url) => options.publicUrls?.(url) ?? true,
		close: async () => undefined,
		fetchContent: async () => options.repo ?? repoContent(undefined),
		fetchHtml: async (url) => ({ html: options.html ?? "", url }),
		fetchImage: (url) => {
			const firstTry = !fetched.includes(url);
			fetched.push(url);
			if (firstTry && options.failOnce?.includes(url)) {
				return Promise.reject(new Error(`timeout for ${url}`));
			}
			const found = options.images?.[url];
			if (!found) {
				return Promise.reject(new Error(`no fixture for ${url}`));
			}
			return Promise.resolve(found);
		},
		isDeadPicture: options.isDeadPicture,
		now: () => new Date("2026-11-29T00:00:00Z"),
		sleep: async () => undefined,
		upload:
			options.upload ??
			((_bytes, key) => {
				uploads.push(key);
				return Promise.resolve(`https://r2.test/${key}`);
			}),
	};
	return { services, uploads, fetched, captured };
}

const VERSION = new Date("2026-11-29T00:00:00Z").getTime().toString(36);

describe("cover rules end to end with fakes", () => {
	test("a repo with a website: screenshot cover, website stored, repo kept", async () => {
		const readme = "![demo](./docs/demo.png)";
		const fake = fakeServices({
			repo: repoContent("https://acme.dev", readme),
			images: {
				"https://raw.githubusercontent.com/acme/tool/HEAD/docs/demo.png": image(
					"x",
					1000,
					600
				),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
				ogImage: "https://opengraph.githubassets.com/1/acme/tool",
				screenshots: ["https://opengraph.githubassets.com/1/acme/tool"],
			},
			fake.services
		);
		expect(fake.captured).toEqual(["https://acme.dev/"]);
		expect(outcome.cover).toEqual({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
			screenshots: [
				`https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
				`https://r2.test/covers/tool/acme-readme.png?v=${VERSION}`,
			],
		});
		expect(outcome.entryFields).toEqual({
			homepageUrl: "https://acme.dev/",
			repoUrl: "https://github.com/acme/tool",
		});
	});

	test("a challenge page falls through to a wide og:image", async () => {
		const fake = fakeServices({
			shot: {
				ok: false,
				reason: "challenge",
				ogImage: "https://acme.dev/og.png",
			},
			images: { "https://acme.dev/og.png": image("x", 1200, 630) },
		});
		const outcome = await resolveCover(
			{ kind: "mcp", slug: "acme", homepageUrl: "https://acme.dev" },
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("og");
		expect(fake.uploads).toEqual(["covers/mcp/acme-og.png"]);
		expect(outcome.failures).toEqual([
			{ rule: "screenshot", reason: "challenge" },
		]);
	});

	test("a repo with no website takes the first large README image", async () => {
		const readme = [
			"![build](https://img.shields.io/badge/build-passing-green)",
			"![tiny](https://cdn.acme.dev/tiny.png)",
			"![hero](https://cdn.acme.dev/hero.png)",
		].join("\n");
		const fake = fakeServices({
			repo: repoContent(undefined, readme),
			images: {
				"https://cdn.acme.dev/tiny.png": image("x", 120, 120),
				"https://cdn.acme.dev/hero.png": image("x", 1280, 720),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "skill",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(fake.captured).toEqual([]);
		expect(fake.fetched).toEqual([
			"https://cdn.acme.dev/tiny.png",
			"https://cdn.acme.dev/hero.png",
		]);
		expect(outcome.cover?.coverSource).toBe("readme");
		expect(fake.uploads).toEqual(["covers/skill/acme-readme.png"]);
		expect(outcome.entryFields).toEqual({
			repoUrl: "https://github.com/acme/tool",
		});
	});

	test("the GitHub card only when nothing else is found", async () => {
		const fake = fakeServices({
			repo: repoContent("https://www.npmjs.com/package/acme"),
			images: {
				"https://opengraph.githubassets.com/1/acme/tool": image("x", 1200, 600),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
				repoUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("github-card");
		expect(fake.uploads).toEqual(["covers/tool/acme-card.png"]);
		expect(outcome.entryFields).toEqual({});
	});

	test("a GitHub card that fails once is fetched again", async () => {
		const card = "https://opengraph.githubassets.com/1/acme/tool";
		const fake = fakeServices({
			repo: repoContent(undefined),
			failOnce: [card],
			images: { [card]: image("x", 1200, 600) },
		});
		const outcome = await resolveCover(
			{ kind: "tool", slug: "acme", repoUrl: "https://github.com/acme/tool" },
			fake.services
		);
		expect(fake.fetched).toEqual([card, card]);
		expect(outcome.cover?.coverSource).toBe("github-card");
		expect(outcome.failures).toEqual([]);
	});

	test("the gallery keeps no dead picture and no original of an own copy", async () => {
		const original = "https://acme.dev/og.png";
		const fake = fakeServices({
			html: '<meta property="og:image" content="/og.png">',
			images: { [original]: image("x", 1200, 630) },
			isDeadPicture: (url) => Promise.resolve(url.endsWith("/gone.png")),
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://acme.dev",
				ogImage: original,
				screenshots: [
					original,
					"https://acme.dev/gone.png",
					"https://acme.dev/shot.png",
				],
			},
			fake.services
		);
		expect(outcome.dead).toEqual(["https://acme.dev/gone.png"]);
		expect(outcome.cover?.screenshots).toEqual([
			`https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
			`https://r2.test/covers/tool/acme-og.png?v=${VERSION}`,
			"https://acme.dev/shot.png",
		]);
	});

	test("a README picture that is the website's preview picture is not stored twice", async () => {
		const raw = "https://raw.githubusercontent.com/acme/tool/HEAD";
		const same = image("x", 1200, 630);
		const images = {
			"https://acme.dev/og.png": same,
			[`${raw}/banner.png`]: same,
		};
		const run = (readme: string, extra: Record<string, FetchedImage> = {}) =>
			fakeServices({
				html: '<meta property="og:image" content="/og.png">',
				images: { ...images, ...extra },
				repo: repoContent("https://acme.dev", readme),
			});
		const entry = {
			homepageUrl: "https://github.com/acme/tool",
			kind: "tool",
			screenshots: [`${raw}/banner.png`],
			slug: "acme",
		};
		const shot = `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`;
		const og = `https://r2.test/covers/tool/acme-og.png?v=${VERSION}`;
		const only = await resolveCover(
			entry,
			run("![banner](./banner.png)").services
		);
		expect(only.cover?.screenshots).toEqual([shot, og]);
		expect(only.failures).toEqual([{ reason: "same-picture", rule: "readme" }]);
		// The next picture of the README is another one: that is stored.
		const next = await resolveCover(
			entry,
			run("![banner](./banner.png)\n![demo](./demo.png)", {
				[`${raw}/demo.png`]: image("x", 1000, 600),
			}).services
		);
		expect(next.cover?.screenshots).toEqual([
			shot,
			og,
			`https://r2.test/covers/tool/acme-readme.png?v=${VERSION}`,
		]);
	});

	test("an entry with no cover stays unchecked for the next run", async () => {
		const sets: Record<string, unknown>[] = [];
		const { deps } = fakePipelineDeps({
			models: {
				Entry: {
					updateOne: (
						_filter: unknown,
						update: { $set: Record<string, unknown> }
					) => {
						sets.push(update.$set);
						return Promise.resolve();
					},
				},
			},
		});
		const checkedAt = new Date("2026-11-29T00:00:00Z");
		const entry = { kind: "tool", slug: "acme" };
		await saveCover(
			deps,
			entry,
			{ cover: null, entryFields: {}, failures: [], website: null },
			checkedAt
		);
		await saveCover(
			deps,
			entry,
			{
				cover: {
					coverSource: "readme",
					ogImage: "https://r2.test/a.png",
					screenshots: ["https://r2.test/a.png"],
				},
				entryFields: {},
				failures: [],
				website: null,
			},
			checkedAt
		);
		await saveCover(
			deps,
			entry,
			{
				cover: null,
				entryFields: { repoUrl: "https://github.com/acme/tool" },
				failures: [],
				website: null,
			},
			checkedAt
		);
		expect(sets).toHaveLength(2);
		expect(sets[0]?.coverCheckedAt).toEqual(checkedAt);
		expect(sets[1]).toEqual({ repoUrl: "https://github.com/acme/tool" });
	});

	test("without a browser the cover is pending and keeps the best other image", async () => {
		const fake = fakeServices({
			shot: null,
			html: '<meta property="og:image" content="/og.png">',
			images: { "https://acme.dev/og.png": image("x", 1200, 630) },
		});
		const outcome = await resolveCover(
			{ kind: "tool", slug: "acme", homepageUrl: "https://acme.dev" },
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("pending");
		expect(outcome.cover?.ogImage).toBe(
			`https://r2.test/covers/tool/acme-og.png?v=${VERSION}`
		);
	});

	test("a homepage that fails the public URL guard is never opened", async () => {
		const fake = fakeServices({
			publicUrls: (url) => !url.includes("intranet"),
			repo: repoContent(undefined),
			images: {
				"https://opengraph.githubassets.com/1/acme/tool": image("x", 1200, 600),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://intranet.acme.dev",
				repoUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(fake.captured).toEqual([]);
		expect(outcome.website).toBeNull();
		expect(outcome.cover?.coverSource).toBe("github-card");
	});

	test("an R2 failure or an unreadable repo is thrown for a retry", async () => {
		const failing = fakeServices({
			upload: () => Promise.reject(new Error("R2 down")),
		});
		await expect(
			resolveCover(
				{ kind: "tool", slug: "acme", homepageUrl: "https://acme.dev" },
				failing.services
			)
		).rejects.toThrow("R2 down");
		const unreadable = fakeServices({
			repo: { state: "unreadable", text: "", meta: {}, url: "x", error: "403" },
		});
		await expect(
			resolveCover(
				{
					kind: "tool",
					slug: "acme",
					homepageUrl: "https://github.com/acme/tool",
				},
				unreadable.services
			)
		).rejects.toThrow("GitHub repo unreadable");
	});
});
