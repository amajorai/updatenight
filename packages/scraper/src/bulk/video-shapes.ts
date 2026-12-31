/**
 * `bun run bulk video-shapes [--limit N] [--dry-run]`: reads the size of every
 * stored video that has none, from the start of its file, and saves it, so the
 * player has its shape before the video loads. Somebody starts it by hand; no
 * schedule runs it. A dry run only counts. `--limit` is the most stories and
 * the most entries of one run, newest first.
 *
 * Only a size that is missing is written, so a run can be repeated; a video
 * whose file does not tell its size is asked again by the next run.
 */
import type { NewsMedia } from "@updatenight/types/news";
import { KEEP_UPDATED_AT, type SweepOptions } from "../outlets/sweep-parts.ts";
import { short } from "./covers-resolve.ts";
import type { Model } from "./deps.ts";
import { runPool } from "./run-pool.ts";
import type { VideoShape } from "./video-shape.ts";

const AT_ONCE = 4;
const NO_SIZE = { kind: "video", width: { $exists: false } } as const;

export const VIDEOS_WITHOUT_SIZE = { media: { $elemMatch: NO_SIZE } } as const;

export interface VideoShapesDeps {
	Entry: Model;
	log: (line: string) => void;
	News: Model;
	videoShape: (url: string) => Promise<VideoShape | undefined>;
}

export interface VideoShapeCounts {
	errors: number;
	/** Rows with a video that has no size. */
	rows: number;
	/** Videos that got their size. */
	saved: number;
	/** Videos whose file did not tell. */
	unknown: number;
}

interface MediaRow {
	_id: unknown;
	media?: NewsMedia[];
}

async function shapeRows(
	model: Model,
	deps: VideoShapesDeps,
	{ dryRun, limit }: SweepOptions
): Promise<VideoShapeCounts> {
	const counts: VideoShapeCounts = {
		errors: 0,
		rows: 0,
		saved: 0,
		unknown: 0,
	};
	if (dryRun) {
		const waiting: number = await model.countDocuments(VIDEOS_WITHOUT_SIZE);
		counts.rows = Math.min(waiting, limit ?? waiting);
		return counts;
	}
	const query = model
		.find(VIDEOS_WITHOUT_SIZE)
		.select("media")
		.sort({ _id: -1 });
	const rows: MediaRow[] = await (limit ? query.limit(limit) : query).lean();
	counts.rows = rows.length;
	await runPool(
		rows,
		AT_ONCE,
		async (row) => {
			try {
				for (const { kind, url, width } of row.media ?? []) {
					if (kind !== "video" || width) {
						continue;
					}
					const shape = await deps.videoShape(url);
					if (!shape) {
						counts.unknown++;
						continue;
					}
					await model.updateOne(
						{ _id: row._id, media: { $elemMatch: { ...NO_SIZE, url } } },
						{
							$set: {
								"media.$.height": shape.height,
								"media.$.width": shape.width,
							},
						},
						KEEP_UPDATED_AT
					);
					counts.saved++;
				}
			} catch (error) {
				counts.errors++;
				deps.log(`video-shapes: ${row._id} failed: ${short(error)}`);
			}
		},
		() => false
	);
	return counts;
}

async function realDeps(): Promise<VideoShapesDeps> {
	const { connectMongo, Entry, News } = await import("@updatenight/db");
	const { fetchVideoShape } = await import("./news-image-fetch.ts");
	await connectMongo();
	return {
		Entry,
		News,
		log: (line) => console.log(line),
		videoShape: fetchVideoShape,
	};
}

export async function runVideoShapes(
	options: SweepOptions = {},
	given?: VideoShapesDeps
) {
	const deps = given ?? (await realDeps());
	const news = await shapeRows(deps.News, deps, options);
	const entries = await shapeRows(deps.Entry, deps, options);
	return { entries, errors: news.errors + entries.errors, news };
}
