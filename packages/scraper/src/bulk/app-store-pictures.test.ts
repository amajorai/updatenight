import { describe, expect, test } from "bun:test";
import type { StoreReader } from "./app-store.ts";
import {
	APP_CATEGORY,
	addStorePictures,
	NOT_THE_APP,
	runStorePictures,
	STORE_PICTURES_QUERY,
	storeUpdate,
} from "./app-store-pictures.ts";
import { image } from "./covers.fixtures.ts";
import type { CoverServices } from "./covers-resolve.ts";
import type { PipelineDeps } from "./deps.ts";

const NOW = new Date("2026-12-30T00:00:00Z");
const VERSION = NOW.getTime().toString(36);
const SITE_COVER = "https://r2.test/covers/tool/acme.jpg?v=1";

interface Row {
	slug: string;
	[key: string]: unknown;
}

function apple(count: number, name = "Acme"): string {
	return JSON.stringify({
		results: [
			{
				wrapperType: "software",
				trackName: name,
				screenshotUrls: Array.from(
					{ length: count },
					(_, index) =>
						`https://is1-ssl.mzstatic.com/image/${index + 1}.jpg/320x480bb.jpg`
				),
			},
		],
	});
}

function setup(row: Row, options: { json?: string; side?: number } = {}) {
	const updates: unknown[][] = [];
	const uploads: string[] = [];
	const asked: string[] = [];
	const lines: string[] = [];
	const finds: unknown[] = [];
	const list = {
		lean: async () => [row],
		limit: () => list,
		select: () => list,
		skip: () => list,
		sort: () => list,
	};
	const Entry = {
		find: (filter: unknown) => {
			finds.push(filter);
			return list;
		},
		findById: () => ({ select: () => ({ lean: async () => row }) }),
		updateOne: (...args: unknown[]) => {
			updates.push(args);
			return Promise.resolve({});
		},
	};
	const services = {
		fetchImage: (url: string) =>
			Promise.resolve(image(url, options.side ?? 554, options.side ?? 1200)),
		now: () => NOW,
		upload: (_bytes: Uint8Array, key: string) => {
			uploads.push(key);
			return Promise.resolve(`https://r2.test/${key}`);
		},
	};
	const reader: StoreReader = {
		fetchHtml: (url) => {
			asked.push(url);
			return Promise.resolve({
				html: '<a href="https://apps.apple.com/app/id1234567890">App</a>',
				url,
			});
		},
		fetchJson: (url) => {
			asked.push(url);
			return Promise.resolve(options.json ?? apple(6));
		},
	};
	const deps = {
		connect: async () => undefined,
		covers: services as unknown as CoverServices,
		log: (line: string) => lines.push(line),
		models: { Entry } as unknown as PipelineDeps["models"],
	};
	return { asked, deps, finds, lines, reader, services, updates, uploads };
}

const TOOL: Row = {
	_id: "1",
	kind: "tool",
	slug: "acme",
	homepageUrl: "https://acme.dev",
	categories: ["Productivity"],
	ogImage: SITE_COVER,
	coverSource: "screenshot",
	screenshots: [SITE_COVER],
};

function stored(index: number): string {
	return `https://r2.test/covers/tool/acme-store-${index}.png?v=${VERSION}`;
}

describe("store pictures of one tool", () => {
	test("fill the free places, keep the cover and add the category", async () => {
		const run = setup(TOOL);
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.updates).toEqual([
			[
				{ _id: "1", ogImage: SITE_COVER },
				{
					$addToSet: { categories: APP_CATEGORY },
					$push: {
						screenshots: {
							$each: [stored(1), stored(2), stored(3)],
							$slice: 4,
						},
					},
				},
				{ timestamps: false },
			],
		]);
	});

	test("a tool without any picture gets a cover from the store", async () => {
		const run = setup({
			...TOOL,
			ogImage: undefined,
			coverSource: undefined,
			screenshots: [],
		});
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.updates[0]?.[0]).toEqual({ _id: "1", ogImage: null });
		expect(run.updates[0]?.[1]).toMatchObject({
			$set: {
				coverSource: "app-store",
				ogImage: stored(1),
				screenshots: [stored(1), stored(2), stored(3), stored(4)],
			},
		});
	});

	test("the GitHub card of the last resort makes room", () => {
		const update = storeUpdate(
			{ ...TOOL, _id: "1", kind: "tool", coverSource: "github-card" },
			[stored(1)]
		);
		expect(update?.$set).toEqual({
			coverSource: "app-store",
			ogImage: stored(1),
			screenshots: [stored(1)],
		});
	});

	test("a full gallery is left alone and only the category is added", async () => {
		const run = setup({
			...TOOL,
			screenshots: [1, 2, 3, 4].map((n) => `https://acme.dev/${n}.png`),
		});
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.uploads).toEqual([]);
		expect(run.updates[0]?.[1]).toEqual({
			$addToSet: { categories: APP_CATEGORY },
		});
	});

	test("a second run adds nothing", async () => {
		const run = setup({
			...TOOL,
			categories: ["Productivity", APP_CATEGORY],
			screenshots: [SITE_COVER, stored(1)],
		});
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.uploads).toEqual([]);
		expect(run.updates).toEqual([]);
	});

	test("three categories stay three", () => {
		const entry = {
			...TOOL,
			_id: "1",
			kind: "tool",
			categories: ["a", "b", "c"],
		};
		expect(storeUpdate(entry, [])).toBeNull();
	});

	test("icons are no screenshots", async () => {
		const run = setup(TOOL, { side: 120 });
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.uploads).toEqual([]);
	});

	test("the app of somebody else changes nothing", async () => {
		const run = setup(TOOL, { json: apple(3, "Another Product") });
		await addStorePictures(run.deps, "1", run.services, run.reader);
		expect(run.updates).toEqual([]);
	});

	test("only tools are looked at, and GitHub is not a product's website", async () => {
		const skill = setup({ ...TOOL, kind: "skill" });
		await addStorePictures(skill.deps, "1", skill.services, skill.reader);
		expect(skill.asked).toEqual([]);
		const repo = setup({
			...TOOL,
			homepageUrl: "https://github.com/acme/acme",
		});
		await addStorePictures(repo.deps, "1", repo.services, repo.reader);
		expect(repo.asked).toEqual([]);
	});

	test("a tool whose website links to another app is left alone", async () => {
		const run = setup({ ...TOOL, slug: "tdesktop" });
		expect(
			await addStorePictures(run.deps, "1", run.services, run.reader)
		).toBeNull();
		expect(run.asked).toEqual([]);
		expect(run.updates).toEqual([]);
		expect(STORE_PICTURES_QUERY.slug).toEqual({ $nin: NOT_THE_APP });
	});

	test("a website that leads to GitHub does not get GitHub's app", async () => {
		const run = setup(TOOL);
		const reader: StoreReader = {
			...run.reader,
			fetchHtml: () =>
				Promise.resolve({
					html: '<meta name="apple-itunes-app" content="app-id=1477376905">',
					url: "https://github.com/acme/acme",
				}),
		};
		expect(
			await addStorePictures(run.deps, "1", run.services, reader)
		).toBeNull();
		expect(run.asked).toEqual([]);
		expect(run.updates).toEqual([]);
	});

	test("a store that does not answer never fails the tool", async () => {
		const run = setup(TOOL);
		const reader: StoreReader = {
			...run.reader,
			fetchHtml: () => Promise.reject(new Error("timeout")),
		};
		expect(
			await addStorePictures(run.deps, "1", run.services, reader)
		).toBeNull();
		expect(run.lines).toEqual(["store pictures: kept 1: timeout"]);
	});
});

describe("store pictures of the stored tools", () => {
	const noPause = () => Promise.resolve();

	test("without --write it only looks", async () => {
		const run = setup(TOOL);
		expect(await runStorePictures(run.deps, {}, run.reader, noPause)).toEqual({
			checked: 1,
			found: 1,
		});
		expect(run.finds).toEqual([STORE_PICTURES_QUERY]);
		expect(run.uploads).toEqual([]);
		expect(run.updates).toEqual([]);
	});

	test("with --write it stores the pictures", async () => {
		const run = setup(TOOL);
		await runStorePictures(run.deps, { write: true }, run.reader, noPause);
		expect(run.updates).toHaveLength(1);
	});

	test("with --write and no picture storage it stops first", async () => {
		const run = setup(TOOL);
		const deps = { ...run.deps, covers: undefined };
		await expect(
			runStorePictures(deps, { write: true }, run.reader, noPause)
		).rejects.toThrow("R2");
	});
});
