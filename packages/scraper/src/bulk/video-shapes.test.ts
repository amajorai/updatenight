import { expect, test } from "bun:test";
import { rowsModel } from "../testing/pipeline-deps.ts";
import type { Model } from "./deps.ts";
import { runVideoShapes, VIDEOS_WITHOUT_SIZE } from "./video-shapes.ts";

const CLIP = "https://acme.dev/clip.mp4";
const SILENT = "https://acme.dev/silent.mp4";

function setup() {
	const news = rowsModel([
		{
			_id: "n1",
			media: [
				{ kind: "video", url: CLIP },
				{ kind: "video", url: SILENT },
				{
					height: 9,
					kind: "video",
					url: "https://acme.dev/known.mp4",
					width: 16,
				},
				{ kind: "image", url: "https://acme.dev/a.png" },
			],
		},
	]);
	const entry = rowsModel([
		{ _id: "e1", media: [{ kind: "video", url: "https://acme.dev/down.mp4" }] },
	]);
	const asked: string[] = [];
	const lines: string[] = [];
	const counting = (model: object) =>
		({ ...model, countDocuments: async () => 7 }) as unknown as Model;
	const deps = {
		Entry: counting(entry.model),
		News: counting(news.model),
		log: (line: string) => lines.push(line),
		videoShape: (url: string) => {
			asked.push(url);
			if (url.endsWith("down.mp4")) {
				return Promise.reject(new Error("no answer"));
			}
			return Promise.resolve(
				url === CLIP ? { height: 1920, width: 1080 } : undefined
			);
		},
	};
	return { asked, deps, entry, lines, news };
}

test("saves the size of each video that has none and leaves the rest", async () => {
	const { asked, deps, entry, lines, news } = setup();
	const result = await runVideoShapes({}, deps);
	expect(news.filters).toEqual([VIDEOS_WITHOUT_SIZE]);
	expect(asked).toEqual([CLIP, SILENT, "https://acme.dev/down.mp4"]);
	expect(news.updates).toEqual([
		{
			filter: {
				_id: "n1",
				media: {
					$elemMatch: { kind: "video", url: CLIP, width: { $exists: false } },
				},
			},
			update: { $set: { "media.$.height": 1920, "media.$.width": 1080 } },
		},
	]);
	expect(entry.updates).toEqual([]);
	expect(lines).toHaveLength(1);
	expect(result).toEqual({
		entries: { errors: 1, rows: 1, saved: 0, unknown: 0 },
		errors: 1,
		news: { errors: 0, rows: 1, saved: 1, unknown: 1 },
	});
});

test("a dry run only counts", async () => {
	const { asked, deps, entry, news } = setup();
	const result = await runVideoShapes({ dryRun: true, limit: 5 }, deps);
	expect(result.news.rows).toBe(5);
	expect(asked).toEqual([]);
	expect([...news.updates, ...entry.updates]).toEqual([]);
});
