import { describe, expect, it } from "bun:test";
import { fakePipelineDeps, rowsModel } from "../testing/pipeline-deps.ts";
import type { NewsImageDeps } from "./news-image.ts";
import {
	attachNewsImage,
	NEWS_IMAGES_CONCURRENCY,
	newsImagesFilter,
	runNewsImages,
} from "./news-images.ts";

type Row = Record<string, unknown>;

function fakePipeline(rows: Row[]) {
	const News = rowsModel(rows);
	const { deps, lines } = fakePipelineDeps({ models: { News: News.model } });
	return { deps, News, lines };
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
		const { deps, News } = fakePipeline([
			{ _id: "a", sourceUrl: "https://e.com/1", title: "One" },
			{ _id: "b", sourceUrl: "https://x.com/someone", title: "Two" },
		]);
		const result = await runNewsImages(deps, noPictures, { limit: 2 });

		expect(News.filters.at(-1)).toEqual(newsImagesFilter(false));
		expect(News.query.sort).toEqual({ postedAt: -1, _id: -1 });
		expect(News.query.limit).toBe(2);
		expect(result.checked).toBe(2);
		expect(result.skipped).toBe(2);
		expect(result["skip:no-image"]).toBe(1);
		expect(result["skip:x-post-without-media"]).toBe(1);
		// Four lanes run at once, so the order of the writes is not fixed.
		expect(News.updates.map((u) => String(u.filter._id)).sort()).toEqual([
			"a",
			"b",
		]);
		for (const { update } of News.updates) {
			expect((update.$set as Row).imageCheckedAt).toBeInstanceOf(Date);
		}
	});

	it("writes nothing in a dry run", async () => {
		const { deps, News } = fakePipeline([
			{ _id: "a", sourceUrl: "https://e.com/1" },
		]);
		const result = await runNewsImages(deps, noPictures, { dryRun: true });

		expect(result.checked).toBe(1);
		expect(News.updates).toEqual([]);
	});

	it("never lets a picture failure block a new news item", async () => {
		const { deps, News, lines } = fakePipeline([]);
		const broken: NewsImageDeps = {
			...noPictures,
			fetchHtml: () => {
				throw new Error("boom");
			},
			countOrigin: () => Promise.reject(new Error("db down")),
		};
		News.model.updateOne = () => Promise.reject(new Error("db down"));

		await attachNewsImage(deps, broken, {
			_id: "n1",
			sourceUrl: "https://e.com/1",
		});
		expect(lines.some((line) => line.includes("no picture for n1"))).toBe(true);
	});
});
