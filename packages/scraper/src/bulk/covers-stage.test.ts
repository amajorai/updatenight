import { describe, expect, test } from "bun:test";
import type { SourceContent } from "./content.ts";
import type { CaptureResult, CoverBrowser } from "./cover-browser.ts";
import {
	type CoverServices,
	coverNewEntry,
	R2_MISSING_MESSAGE,
	runCovers,
} from "./covers.ts";
import { imageSize } from "./covers-rules.ts";
import { type Doc, FIXED_NOW, fakeDeps } from "./fake-store.ts";
import type { FetchedImage } from "./guarded-fetch.ts";

const VERSION = FIXED_NOW.getTime().toString(36);
const OLD_CARD = "https://opengraph.githubassets.com/1/acme/old";

function pngImage(url: string, width: number, height: number): FetchedImage {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	const size = imageSize(bytes);
	if (!size) {
		throw new Error("bad fixture");
	}
	return { bytes, contentType: "image/png", size, url };
}

function repoContent(
	fullName: string,
	homepage?: string,
	readme = ""
): SourceContent {
	const htmlUrl = `https://github.com/${fullName}`;
	return {
		state: "ok",
		text: "",
		meta: {},
		url: htmlUrl,
		readme,
		github: {
			fullName,
			htmlUrl,
			archived: false,
			topics: [],
			...(homepage ? { homepage } : {}),
		},
	};
}

interface ServiceOptions {
	/** false: no screenshot browser on this machine. */
	browser?: boolean;
	images?: Record<string, FetchedImage>;
	repos?: Record<string, SourceContent>;
	shots?: Record<string, CaptureResult>;
	upload?: CoverServices["upload"];
}

/** Cover services with every network call answered from fixtures. */
function coverServices(options: ServiceOptions = {}) {
	const calls = { browser: 0, closes: 0 };
	const captured: string[] = [];
	const uploads: string[] = [];
	const browser: CoverBrowser = {
		capture: (url) => {
			captured.push(url);
			return Promise.resolve(
				options.shots?.[url] ?? {
					ok: true,
					jpeg: new Uint8Array([1, 2, 3]),
					finalUrl: url,
				}
			);
		},
		close: () => Promise.resolve(),
	};
	const services: CoverServices = {
		browser: () => {
			calls.browser++;
			return Promise.resolve(options.browser === false ? null : browser);
		},
		checkUrl: () => Promise.resolve(true),
		close: () => {
			calls.closes++;
			return Promise.resolve();
		},
		fetchContent: (url) => {
			const repo = options.repos?.[url];
			return repo
				? Promise.resolve(repo)
				: Promise.reject(new Error(`no repo fixture for ${url}`));
		},
		fetchHtml: (url) => Promise.resolve({ html: "", url }),
		fetchImage: (url) => {
			const found = options.images?.[url];
			return found
				? Promise.resolve(found)
				: Promise.reject(new Error(`no image fixture for ${url}`));
		},
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		upload:
			options.upload ??
			((_bytes, key) => {
				uploads.push(key);
				return Promise.resolve(`https://r2.test/${key}`);
			}),
	};
	return { services, calls, captured, uploads };
}

function entry(slug: string, created: string, fields: Doc = {}): Doc {
	return {
		kind: "tool",
		slug,
		status: "published",
		createdAt: new Date(created),
		updatedAt: new Date(created),
		...fields,
	};
}

/** The Entry updates with the options they were sent with. */
function recordEntryWrites(fake: ReturnType<typeof fakeDeps>) {
	const writes: Array<{ filter: Doc; options: unknown; set: Doc }> = [];
	const updateOne = fake.Entry.updateOne.bind(fake.Entry);
	fake.Entry.updateOne = (filter, update, options) => {
		writes.push({ filter, set: update.$set ?? {}, options });
		return updateOne(filter, update, options);
	};
	return writes;
}

function dryRunSlugs(lines: readonly string[]): string[] {
	return lines
		.filter((line) => line.startsWith("covers (dry run): "))
		.map((line) => line.split(" ")[3] ?? "");
}

describe("covers stage selection", () => {
	function seeded() {
		const fake = fakeDeps();
		fake.Entry.seed(
			entry("stale", "2025-02-01T00:00:00Z", {
				updatedAt: new Date("2025-06-01T00:00:00Z"),
				coverCheckedAt: new Date("2025-05-01T00:00:00Z"),
			})
		);
		fake.Entry.seed(
			entry("fresh", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://fresh.dev",
			})
		);
		fake.Entry.seed(
			entry("checked", "2024-12-01T00:00:00Z", {
				updatedAt: new Date("2025-05-01T00:00:00Z"),
				coverCheckedAt: new Date("2025-06-01T00:00:00Z"),
			})
		);
		fake.Entry.seed(
			entry("gone", "2024-11-01T00:00:00Z", { status: "archived" })
		);
		fake.Entry.seed(
			entry("server", "2025-03-01T00:00:00Z", {
				kind: "mcp",
				repoUrl: "https://github.com/acme/server",
				ogImage: OLD_CARD,
			})
		);
		return fake;
	}

	test("a dry run lists the waiting entries oldest first and needs no services", async () => {
		const fake = seeded();
		const services = coverServices();

		const result = await runCovers(fake.deps, { dryRun: true });

		expect(result).toMatchObject({ items: 3, errors: 0, screenshot: 0 });
		expect(fake.lines).toEqual([
			"covers: 3 entries",
			"covers (dry run): tool/fresh site https://fresh.dev/ repo - cover -",
			"covers (dry run): tool/stale site - repo - cover -",
			`covers (dry run): mcp/server site - repo https://github.com/acme/server cover ${OLD_CARD}`,
		]);
		expect(fake.Entry.updates).toEqual([]);
		expect(fake.ScrapeJob.all()).toEqual([]);

		// Services given to a dry run are never used.
		await runCovers(fake.deps, { dryRun: true }, services.services);
		expect(services.calls.browser).toBe(0);
		expect(fake.Entry.updates).toEqual([]);
	});

	test("force takes checked entries too; kinds and limit narrow the run", async () => {
		const fake = seeded();
		await runCovers(fake.deps, { dryRun: true, force: true });
		expect(dryRunSlugs(fake.lines)).toEqual([
			"tool/checked",
			"tool/fresh",
			"tool/stale",
			"mcp/server",
		]);

		fake.lines.length = 0;
		await runCovers(fake.deps, { dryRun: true, kinds: ["mcp"] });
		expect(dryRunSlugs(fake.lines)).toEqual(["mcp/server"]);

		fake.lines.length = 0;
		await runCovers(fake.deps, { dryRun: true, limit: 1 });
		expect(dryRunSlugs(fake.lines)).toEqual(["tool/fresh"]);
	});

	test("only GitHub cards: a card, a data URL, a pending or a missing cover", async () => {
		const fake = fakeDeps();
		const created = "2025-01-01T00:00:00Z";
		fake.Entry.seed(entry("card", created, { ogImage: OLD_CARD }));
		fake.Entry.seed(
			entry("inline", created, { ogImage: "data:image/png;base64,AA" })
		);
		fake.Entry.seed(
			entry("waiting", created, {
				ogImage: "https://r2.test/w.png",
				coverSource: "pending",
			})
		);
		fake.Entry.seed(entry("bare", created, { ogImage: "" }));
		fake.Entry.seed(
			entry("real", created, {
				ogImage: "https://r2.test/real.jpg",
				coverSource: "screenshot",
			})
		);
		fake.Entry.seed(
			entry("gallery", created, {
				screenshots: ["https://r2.test/shot.jpg"],
			})
		);

		await runCovers(fake.deps, {
			dryRun: true,
			force: true,
			onlyGithubCards: true,
		});

		expect(dryRunSlugs(fake.lines)).toEqual([
			"tool/card",
			"tool/inline",
			"tool/waiting",
			"tool/bare",
		]);
	});
});

describe("covers stage runs", () => {
	test("writes each cover oldest first without touching updatedAt and records the job", async () => {
		const fake = fakeDeps();
		const writes = recordEntryWrites(fake);
		const beta = fake.Entry.seed(
			entry("beta", "2025-02-01T00:00:00Z", {
				kind: "mcp",
				homepageUrl: "https://github.com/acme/beta",
			})
		);
		const acme = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
				ogImage: OLD_CARD,
				screenshots: [OLD_CARD, "https://cdn.acme.dev/shot.png"],
			})
		);
		const cover = coverServices({
			repos: {
				"https://github.com/acme/beta": repoContent(
					"acme/beta",
					"https://beta.dev"
				),
			},
		});

		const result = await runCovers(
			fake.deps,
			{ concurrency: 1 },
			cover.services
		);

		expect(cover.captured).toEqual(["https://acme.dev/", "https://beta.dev/"]);
		expect(cover.uploads).toEqual([
			"covers/tool/acme.jpg",
			"covers/mcp/beta.jpg",
		]);
		const acmeCover = `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`;
		expect(fake.Entry.byId(acme)).toMatchObject({
			coverSource: "screenshot",
			ogImage: acmeCover,
			// The old GitHub card is dropped, a real screenshot is kept.
			screenshots: [acmeCover, "https://cdn.acme.dev/shot.png"],
			coverCheckedAt: FIXED_NOW,
			homepageUrl: "https://acme.dev",
		});
		expect(fake.Entry.byId(beta)).toMatchObject({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/mcp/beta.jpg?v=${VERSION}`,
			coverCheckedAt: FIXED_NOW,
			homepageUrl: "https://beta.dev/",
			repoUrl: "https://github.com/acme/beta",
		});
		expect(writes.map((write) => write.options)).toEqual([
			{ timestamps: false },
			{ timestamps: false },
		]);
		expect(result).toMatchObject({
			items: 2,
			errors: 0,
			screenshot: 2,
			none: 0,
			homepageSet: 1,
			repoSet: 1,
		});
		expect(fake.lines[0]).toBe("covers: 2 entries");
		expect(fake.lines[1]).toBe(
			`covers: tool/acme screenshot ${acmeCover} | was ${OLD_CARD} | site https://acme.dev/`
		);
		expect(fake.ScrapeJob.all()).toEqual([
			expect.objectContaining({
				stage: "covers",
				sourceKind: "bulk",
				inputSize: 2,
				status: "done",
				stats: { covers: expect.objectContaining({ screenshot: 2 }) },
			}),
		]);
		// The CLI closes the browser; the stage leaves it open.
		expect(cover.calls.closes).toBe(0);

		// Both entries are checked now, so a second run finds nothing.
		fake.lines.length = 0;
		const again = await runCovers(fake.deps, {}, cover.services);
		expect(again.items).toBe(0);
		expect(cover.captured).toHaveLength(2);
	});

	test("rule failures are counted per rule and reason", async () => {
		const fake = fakeDeps();
		fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
			})
		);
		const cover = coverServices({
			shots: {
				"https://acme.dev/": {
					ok: false,
					reason: "challenge",
					ogImage: "https://acme.dev/og.png",
				},
			},
			images: { "https://acme.dev/og.png": pngImage("og", 1200, 630) },
		});

		const result = await runCovers(fake.deps, {}, cover.services);

		expect(result).toMatchObject({ og: 1, fail_screenshot_challenge: 1 });
		expect(fake.Entry.one({ slug: "acme" })?.coverSource).toBe("og");
		expect(fake.lines[1]).toEndWith("| fails screenshot challenge");
	});

	test("an entry that fails is counted, logged and left unchecked while the others go on", async () => {
		const fake = fakeDeps();
		const broken = fake.Entry.seed(
			entry("broken", "2025-01-01T00:00:00Z", {
				repoUrl: "https://github.com/acme/broken",
			})
		);
		const nothing = fake.Entry.seed(entry("nothing", "2025-01-02T00:00:00Z"));
		const ok = fake.Entry.seed(
			entry("ok", "2025-01-03T00:00:00Z", {
				homepageUrl: "https://ok.dev",
			})
		);
		const cover = coverServices({
			repos: {
				"https://github.com/acme/broken": {
					state: "unreadable",
					text: "",
					meta: {},
					url: "https://github.com/acme/broken",
					error: "403 rate limited",
				},
			},
		});

		const result = await runCovers(
			fake.deps,
			{ concurrency: 1 },
			cover.services
		);

		expect(result).toMatchObject({
			items: 3,
			errors: 1,
			none: 1,
			screenshot: 1,
		});
		expect(fake.lines).toContain(
			"covers: failed tool/broken: GitHub repo unreadable: 403 rate limited"
		);
		expect(fake.lines).toContain(
			"covers: tool/nothing none - | was - | site -"
		);
		expect(fake.Entry.byId(broken)?.coverCheckedAt).toBeUndefined();
		// No cover found and nothing else to store: no write at all.
		expect(fake.Entry.byId(nothing)?.coverCheckedAt).toBeUndefined();
		expect(fake.Entry.byId(ok)?.coverCheckedAt).toEqual(FIXED_NOW);
		expect(fake.Entry.updates).toHaveLength(1);
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "done",
			stats: { covers: { errors: 1, none: 1, screenshot: 1 } },
		});

		// The next run picks up the two unchecked entries again.
		const again = await runCovers(fake.deps, { dryRun: true });
		expect(again.items).toBe(2);
	});

	test("without R2 or a screenshot browser the run stops before any job or write", async () => {
		const fake = fakeDeps();
		fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
			})
		);

		await expect(runCovers(fake.deps, {})).rejects.toThrow(R2_MISSING_MESSAGE);

		const noBrowser = coverServices({ browser: false });
		await expect(runCovers(fake.deps, {}, noBrowser.services)).rejects.toThrow(
			"covers: no Chromium for screenshots"
		);
		expect(noBrowser.captured).toEqual([]);
		expect(fake.ScrapeJob.all()).toEqual([]);
		expect(fake.Entry.updates).toEqual([]);
		expect(fake.counters.connects).toBe(2);
	});

	test("the services of the deps are used when none are passed", async () => {
		const fake = fakeDeps();
		fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
			})
		);
		const cover = coverServices();
		fake.deps.covers = cover.services;

		await runCovers(fake.deps);

		expect(cover.captured).toEqual(["https://acme.dev/"]);
	});

	test("a job write that fails stops the run, fails the job and is thrown", async () => {
		const fake = fakeDeps();
		fake.Entry.seed(
			entry("first", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://first.dev",
			})
		);
		fake.Entry.seed(
			entry("second", "2025-01-02T00:00:00Z", {
				homepageUrl: "https://second.dev",
			})
		);
		const create = fake.ScrapeJob.create.bind(fake.ScrapeJob);
		fake.ScrapeJob.create = async (fields: Doc) => {
			const job = await create(fields);
			const save = job.save as () => Promise<Doc>;
			let saves = 0;
			// The start of the stage saves once; the first progress save fails.
			job.save = () =>
				++saves === 2 ? Promise.reject(new Error("mongo went away")) : save();
			return job;
		};
		const cover = coverServices();

		await expect(
			runCovers(fake.deps, { concurrency: 1 }, cover.services)
		).rejects.toThrow("mongo went away");

		expect(cover.captured).toEqual(["https://first.dev/"]);
		const [job] = fake.ScrapeJob.all();
		expect(job).toMatchObject({
			status: "failed",
			errors: ["mongo went away"],
			stats: { covers: expect.objectContaining({ screenshot: 1 }) },
		});
		expect(job?.completedAt).toBeInstanceOf(Date);
	});
});

describe("cover of a new entry", () => {
	test("is found, stored and logged", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
				coverSource: "pending",
			})
		);
		const cover = coverServices();
		fake.deps.covers = cover.services;

		await coverNewEntry(fake.deps, id);

		expect(fake.Entry.byId(id)).toMatchObject({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
			coverCheckedAt: FIXED_NOW,
		});
		expect(fake.lines).toHaveLength(1);
		expect(fake.lines[0]).toStartWith("covers: tool/acme screenshot ");
		// No stage job for a single new entry.
		expect(fake.ScrapeJob.all()).toEqual([]);
	});

	test("does nothing without services or for an unknown entry", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
			})
		);
		const reads: unknown[] = [];
		const findById = fake.Entry.findById.bind(fake.Entry);
		fake.Entry.findById = (value: unknown) => {
			reads.push(value);
			return findById(value);
		};

		await coverNewEntry(fake.deps, id);
		expect(reads).toEqual([]);

		const cover = coverServices();
		fake.deps.covers = cover.services;
		await coverNewEntry(fake.deps, "entry404");
		expect(reads).toEqual(["entry404"]);
		expect(cover.captured).toEqual([]);
		expect(fake.Entry.updates).toEqual([]);
		expect(fake.lines).toEqual([]);
	});

	test("a cover problem keeps the pending cover and is only logged", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
				ogImage: "https://acme.dev/logo.png",
				coverSource: "pending",
			})
		);
		const cover = coverServices({
			upload: () => Promise.reject(new Error("R2 down\nstack line")),
		});
		fake.deps.covers = cover.services;

		await coverNewEntry(fake.deps, id);

		expect(fake.lines).toEqual([
			`covers: kept the pending cover of ${id}: R2 down`,
		]);
		expect(fake.Entry.byId(id)).toMatchObject({
			coverSource: "pending",
			ogImage: "https://acme.dev/logo.png",
		});
		expect(fake.Entry.updates).toEqual([]);
	});
});
