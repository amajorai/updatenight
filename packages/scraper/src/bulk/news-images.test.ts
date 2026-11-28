import { describe, expect, it } from "bun:test";
import type { PipelineDeps } from "./deps.ts";
import type { NewsImageDeps } from "./news-image.ts";
import {
	attachNewsImage,
	NEWS_IMAGES_CONCURRENCY,
	newsImagesFilter,
	runNewsImages,
} from "./news-images.ts";

type Row = Record<string, unknown>;

function fakePipeline(rows: Row[]) {
	const seen: { filter?: Row; limit?: number; sort?: Row } = {};
	const updates: Array<{ filter: Row; update: Row }> = [];
	const query = {
		select: () => query,
		sort(value: Row) {
			seen.sort = value;
			return query;
		},
		limit(value: number) {
			seen.limit = value;
			return query;
		},
		lean: () => Promise.resolve(rows),
	};
	const News = {
		find(filter: Row) {
			seen.filter = filter;
			return query;
		},
		updateOne(filter: Row, update: Row) {
			updates.push({ filter, update });
			return Promise.resolve();
		},
	};
	const lines: string[] = [];
	const deps = {
		connect: () => Promise.resolve(),
		models: { News },
		log: (line: string) => lines.push(line),
		now: () => new Date("2026-11-29T00:00:00Z"),
	} as unknown as PipelineDeps;
	return { deps, seen, updates, lines };
}

const noPictures: NewsImageDeps = {
	fetchHtml: (url) => Promise.resolve({ html: "<title>t</title>", url }),
	fetchBytes: () => Promise.reject(new Error("unused")),
	upload: () => Promise.reject(new Error("unused")),
	countOrigin: () => Promise.resolve(0),
	markSiteDefault: () => Promise.resolve(),
};

describe("news-images bulk stage", () => {
	it("looks at unchecked published news newest first, and at all with --force", () => {
		expect(newsImagesFilter(false)).toEqual({
			status: "published",
			imageCheckedAt: { $exists: false },
		});
		expect(newsImagesFilter(true)).toEqual({ status: "published" });
		expect(NEWS_IMAGES_CONCURRENCY).toBe(4);
	});

	it("records the check on every item and counts the skip reasons", async () => {
		const { deps, seen, updates } = fakePipeline([
			{ _id: "a", sourceUrl: "https://e.com/1", title: "One" },
			{ _id: "b", sourceUrl: "https://x.com/someone", title: "Two" },
		]);
		const result = await runNewsImages(deps, noPictures, { limit: 2 });

		expect(seen.filter).toEqual(newsImagesFilter(false));
		expect(seen.sort).toEqual({ postedAt: -1, _id: -1 });
		expect(seen.limit).toBe(2);
		expect(result.checked).toBe(2);
		expect(result.skipped).toBe(2);
		expect(result["skip:no-image"]).toBe(1);
		expect(result["skip:x-post-without-media"]).toBe(1);
		// Four lanes run at once, so the order of the writes is not fixed.
		expect(updates.map((u) => String(u.filter._id)).sort()).toEqual(["a", "b"]);
		for (const { update } of updates) {
			expect((update.$set as Row).imageCheckedAt).toBeInstanceOf(Date);
		}
	});

	it("writes nothing in a dry run", async () => {
		const { deps, updates } = fakePipeline([
			{ _id: "a", sourceUrl: "https://e.com/1" },
		]);
		const result = await runNewsImages(deps, noPictures, { dryRun: true });

		expect(result.checked).toBe(1);
		expect(updates).toEqual([]);
	});

	it("never lets a picture failure block a new news item", async () => {
		const { deps, lines } = fakePipeline([]);
		const broken: NewsImageDeps = {
			...noPictures,
			fetchHtml: () => {
				throw new Error("boom");
			},
			countOrigin: () => Promise.reject(new Error("db down")),
		};
		(deps.models.News as { updateOne: unknown }).updateOne = () =>
			Promise.reject(new Error("db down"));

		await attachNewsImage(deps, broken, {
			_id: "n1",
			sourceUrl: "https://e.com/1",
		});
		expect(lines.some((line) => line.includes("no picture for n1"))).toBe(true);
	});
});
