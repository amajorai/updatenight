import { describe, expect, test } from "bun:test";
import type { CoverServices } from "./covers.ts";
import { type Doc, FIXED_NOW, fakeDeps } from "./fake-store.ts";
import type { PictureCheck } from "./picture-check.ts";
import { type PicturesOptions, runPictures } from "./pictures.ts";

const STORAGE = "https://pictures.example.com";
const PAGE = `${STORAGE}/og/acme-dev.jpg`;
const EMPTY = `${STORAGE}/content/acme.png`;
const GOOD = `${STORAGE}/content/good.png`;
const GONE = "https://acme.dev/og.png";
const DOWN = "https://slow.dev/og.png";
const CHECKED = new Date("2026-12-01T00:00:00Z");

const CHECKS: Record<string, PictureCheck> = {
	[PAGE]: { state: "dead", reason: "not a picture, sent as text/html" },
	[EMPTY]: { state: "dead", reason: "empty file" },
	[GONE]: { state: "dead", reason: "HTTP 404" },
	[DOWN]: { state: "unsure", reason: "HTTP 503" },
};

function entry(slug: string, fields: Doc = {}): Doc {
	return {
		kind: "tool",
		slug,
		status: "published",
		coverCheckedAt: CHECKED,
		coverSource: "og",
		screenshots: [],
		...fields,
	};
}

function setup(entries: Doc[], overrides: Partial<CoverServices> = {}) {
	const fake = fakeDeps();
	for (const doc of entries) {
		fake.Entry.seed(doc);
	}
	const asked: string[] = [];
	const covers: CoverServices = {
		browser: () =>
			Promise.resolve({
				capture: (url) =>
					Promise.resolve({
						ok: true,
						jpeg: new Uint8Array([1]),
						finalUrl: url,
					}),
				close: () => Promise.resolve(),
			}),
		checkUrl: () => Promise.resolve(true),
		close: () => Promise.resolve(),
		fetchContent: () => Promise.reject(new Error("no repo in this test")),
		fetchHtml: (url) => Promise.resolve({ html: "", url }),
		fetchImage: () => Promise.reject(new Error("no picture in this test")),
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		upload: (_bytes, key) => Promise.resolve(`${STORAGE}/${key}`),
		...overrides,
	};
	const run = (options: PicturesOptions) =>
		runPictures(fake.deps, options, {
			check: (url) => {
				asked.push(url);
				return Promise.resolve(CHECKS[url] ?? { state: "ok" });
			},
			covers,
			storageUrl: STORAGE,
		});
	const stored = (slug: string) => fake.Entry.one({ slug }) as Doc;
	return { asked, covers, fake, run, stored };
}

describe("bulk pictures", () => {
	test("reports the dead files of our own storage and writes nothing", async () => {
		const { asked, fake, run } = setup([
			entry("acme", { ogImage: PAGE, screenshots: [PAGE, GOOD] }),
			entry("fine", { ogImage: GOOD, screenshots: [GOOD, GONE] }),
			entry("old", { ogImage: EMPTY, status: "archived" }),
		]);
		expect(await run({})).toMatchObject({ checked: 2, dead: 1, replaced: 0 });
		expect(fake.Entry.updates).toEqual([]);
		// Each address once, and nothing on other sites.
		expect([...asked].sort()).toEqual([GOOD, PAGE].sort());
		expect(fake.lines[0]).toBe(
			`pictures (dry run): tool/acme cover ${PAGE} (not a picture, sent as text/html)`
		);
	});

	test("a dead cover is replaced by the cover rules, once", async () => {
		const { run, stored } = setup([
			entry("acme", {
				homepageUrl: "https://acme.dev",
				ogImage: PAGE,
				screenshots: [PAGE, GOOD],
			}),
		]);
		expect(await run({ write: true })).toMatchObject({ dead: 1, replaced: 1 });
		const after = stored("acme");
		expect(after.ogImage).toStartWith(`${STORAGE}/covers/tool/acme.jpg?v=`);
		expect(after.screenshots).toEqual([after.ogImage, GOOD]);
		expect(after.coverSource).toBe("screenshot");
		expect(await run({ write: true })).toMatchObject({ dead: 0 });
	});

	test("with no new cover the next good picture is shown, or none", async () => {
		const { run, stored } = setup([
			entry("next", { ogImage: PAGE, screenshots: [PAGE, GOOD] }),
			entry("none", { ogImage: EMPTY, screenshots: [EMPTY] }),
		]);
		expect(await run({ write: true })).toMatchObject({ dead: 2, cleared: 2 });
		expect(stored("next")).toMatchObject({
			coverSource: "pending",
			ogImage: GOOD,
			screenshots: [GOOD],
		});
		expect(stored("none").screenshots).toEqual([]);
		for (const field of ["ogImage", "coverSource", "coverCheckedAt"]) {
			expect(stored("none")).not.toHaveProperty(field);
		}
	});

	test("a dead gallery picture goes and the cover stays", async () => {
		const { run, stored } = setup([
			entry("acme", { ogImage: GOOD, screenshots: [GOOD, EMPTY] }),
		]);
		expect(await run({ write: true })).toMatchObject({ dead: 1, gallery: 1 });
		expect(stored("acme")).toMatchObject({
			coverCheckedAt: CHECKED,
			coverSource: "og",
			ogImage: GOOD,
			screenshots: [GOOD],
		});
	});

	test("a second copy of the same file goes, the first one and the cover stay", async () => {
		const copy = `${STORAGE}/og/good-dev.png`;
		const other = `${STORAGE}/content/other.png`;
		const outside = "https://good.dev/og.png";
		const { covers, fake, stored } = setup([
			entry("acme", {
				ogImage: GOOD,
				screenshots: [GOOD, copy, other, outside],
			}),
			// The file is the preview of the component too: it is not taken away.
			entry("dock", {
				componentPreview: { type: "image", url: copy },
				ogImage: GOOD,
				screenshots: [GOOD, copy],
			}),
		]);
		const etags: Record<string, string> = {
			[GOOD]: '"one"',
			[copy]: '"one"',
			[other]: '"two"',
			[outside]: '"one"',
		};
		const services = {
			check: (url: string) =>
				Promise.resolve<PictureCheck>({ etag: etags[url], state: "ok" }),
			covers,
			storageUrl: STORAGE,
		};
		const options = { external: true, write: true };
		expect(await runPictures(fake.deps, options, services)).toMatchObject({
			dead: 1,
			gallery: 1,
		});
		expect(stored("acme")).toMatchObject({
			ogImage: GOOD,
			screenshots: [GOOD, other, outside],
		});
		expect(stored("dock")).toMatchObject({
			componentPreview: { type: "image", url: copy },
			screenshots: [GOOD, copy],
		});
		expect(fake.lines).toContain(
			`pictures: tool/acme gallery ${copy} (the same file as ${GOOD})`
		);
		expect(await runPictures(fake.deps, options, services)).toMatchObject({
			dead: 0,
		});
	});

	test("an entry edited while the run looked at it is left for the next run", async () => {
		const added = `${STORAGE}/content/added.png`;
		const { covers, fake, run, stored } = setup([
			entry("acme", { ogImage: GOOD, screenshots: [GOOD, EMPTY] }),
			entry("next", { ogImage: PAGE, screenshots: [PAGE, GOOD] }),
		]);
		// A person adds a picture to both galleries after the rows were read.
		const result = await runPictures(
			fake.deps,
			{ write: true },
			{
				check: (url) => {
					stored("acme").screenshots = [GOOD, EMPTY, added];
					stored("next").screenshots = [PAGE, GOOD, added];
					return Promise.resolve(CHECKS[url] ?? { state: "ok" });
				},
				covers,
				storageUrl: STORAGE,
			}
		);
		expect(result).toMatchObject({ changed: 2, cleared: 0, gallery: 0 });
		expect(stored("acme").screenshots).toEqual([GOOD, EMPTY, added]);
		expect(stored("next")).toMatchObject({
			ogImage: PAGE,
			screenshots: [PAGE, GOOD, added],
		});
		expect(fake.lines).toContain("pictures: tool/acme changed");
		// The next run reads the new gallery and takes only the dead picture.
		expect(await run({ write: true })).toMatchObject({ dead: 2, gallery: 1 });
		expect(stored("acme").screenshots).toEqual([GOOD, added]);
		expect(stored("next").screenshots).toEqual([GOOD, added]);
	});

	test("a dead preview picture of a component goes, a video is not looked at", async () => {
		const { asked, run, stored } = setup([
			entry("dock", {
				componentPreview: { type: "image", url: EMPTY },
				ogImage: GOOD,
			}),
			entry("film", {
				componentPreview: { type: "video", url: `${STORAGE}/film.mp4` },
			}),
		]);
		expect(await run({ write: true })).toMatchObject({ dead: 1, preview: 1 });
		expect(stored("dock")).not.toHaveProperty("componentPreview");
		expect(stored("dock").ogImage).toBe(GOOD);
		expect(stored("film")).toHaveProperty("componentPreview");
		expect(asked).not.toContain(`${STORAGE}/film.mp4`);
	});

	test("--external takes dead pictures of other sites and keeps the unsure ones", async () => {
		const { fake, run, stored } = setup([
			entry("gone", { ogImage: GONE, screenshots: [GONE] }),
			entry("down", { ogImage: DOWN, screenshots: [DOWN] }),
		]);
		expect(await run({ external: true, write: true })).toMatchObject({
			cleared: 1,
			dead: 1,
			unsure: 1,
		});
		expect(fake.lines).toContain(
			`pictures: not sure, kept: tool/down ${DOWN} (HTTP 503)`
		);
		expect(stored("gone")).not.toHaveProperty("ogImage");
		expect(stored("down").ogImage).toBe(DOWN);
	});

	test("handles at most --limit entries, or only the named ones", async () => {
		const { fake, run, stored } = setup([
			entry("one", { ogImage: PAGE }),
			entry("two", { ogImage: PAGE }),
			entry("three", { ogImage: PAGE }),
		]);
		expect(await run({ slugs: ["three"], write: true })).toMatchObject({
			checked: 1,
			dead: 1,
		});
		expect(await run({ limit: 1, write: true })).toMatchObject({ dead: 1 });
		expect(stored("one")).not.toHaveProperty("ogImage");
		expect(stored("two").ogImage).toBe(PAGE);
		expect(fake.lines).toContain("pictures: stopped at the limit of 1 entries");
	});

	test("a failed repair is counted and leaves the entry as it was", async () => {
		const { run, stored } = setup(
			[entry("acme", { homepageUrl: "https://acme.dev", ogImage: PAGE })],
			{ upload: () => Promise.reject(new Error("storage down")) }
		);
		expect(await run({ write: true })).toMatchObject({ dead: 1, errors: 1 });
		expect(stored("acme").ogImage).toBe(PAGE);
	});
});
