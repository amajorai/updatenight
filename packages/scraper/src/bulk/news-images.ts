import type { NewsImageSkip, NewsImageSource } from "@updatenight/types/news";
import { errorText } from "../error-text.ts";
import type { PipelineDeps } from "./deps.ts";
import type { NewsImageDeps, NewsImageResult } from "./news-image.ts";
import {
	findNewsMedia,
	type NewsMediaResult,
	newsMediaUpdate,
} from "./news-media.ts";
import { runPool } from "./run-pool.ts";

export const NEWS_IMAGES_CONCURRENCY = 4;

export interface NewsImagesOptions {
	concurrency?: number;
	dryRun?: boolean;
	/** Look again at news that were already checked. */
	force?: boolean;
	limit?: number;
}

export interface NewsImagesResult {
	checked: number;
	errors: number;
	items: number;
	seconds: number;
	skipped: number;
	stored: number;
	[key: string]: number;
}

/** Published news the image stage has still to look at, newest first. */
export function newsImagesFilter(force: boolean) {
	return force
		? { status: "published" }
		: { status: "published", imageCheckedAt: { $exists: false } };
}

function count(stats: NewsImagesResult, key: string) {
	stats[key] = (stats[key] ?? 0) + 1;
}

function describe(result: NewsImageResult): string {
	if (result.kind === "skip") {
		return `skip ${result.reason}${result.origin ? ` ${result.origin}` : ""}`;
	}
	const where = result.kind === "stored" ? result.image : result.origin;
	const more =
		result.kind === "stored" && result.media.length > 1
			? ` +${result.media.length - 1} more`
			: "";
	return `${result.source} ${result.size.width}x${result.size.height} ${where}${more}`;
}

/**
 * Bulk stage: finds and stores the picture of every published news item,
 * newest first. Each item records `imageCheckedAt` and, without a picture,
 * `imageSkip`, so a stopped run goes on where it was. `--force` looks
 * again at checked items; `--dry-run` looks without storing or writing.
 */
export async function runNewsImages(
	deps: PipelineDeps,
	imageDeps: NewsImageDeps,
	options: NewsImagesOptions = {}
): Promise<NewsImagesResult> {
	await deps.connect();
	const { News } = deps.models;
	const started = Date.now();
	let query = News.find(newsImagesFilter(options.force ?? false))
		.select({ _id: 1, sourceUrl: 1, title: 1 })
		.sort({ postedAt: -1, _id: -1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const rows: Array<{ _id: unknown; sourceUrl: string; title?: string }> =
		await query.lean();
	const stats: NewsImagesResult = {
		items: rows.length,
		checked: 0,
		stored: 0,
		skipped: 0,
		errors: 0,
		seconds: 0,
	};
	deps.log(
		`news-images: ${rows.length} news to check${options.dryRun ? " (dry run)" : ""}`
	);
	await runPool(
		rows,
		options.concurrency ?? NEWS_IMAGES_CONCURRENCY,
		async (row) => {
			let result: NewsMediaResult;
			try {
				result = await findNewsMedia(row, imageDeps, {
					dryRun: options.dryRun,
				});
			} catch (error) {
				// Storage failures stop nothing else; the item stays unchecked.
				stats.errors++;
				deps.log(`news-images: ${row._id} failed: ${errorText(error)}`);
				return;
			}
			stats.checked++;
			if (result.kind === "skip") {
				stats.skipped++;
				count(stats, `skip:${result.reason satisfies NewsImageSkip}`);
			} else {
				stats.stored++;
				count(stats, `source:${result.source satisfies NewsImageSource}`);
			}
			deps.log(
				`news-images: ${row._id} "${(row.title ?? "").slice(0, 80)}" ${describe(result)}`
			);
			if (!options.dryRun) {
				await News.updateOne(
					{ _id: row._id },
					newsMediaUpdate(result, deps.now())
				);
			}
		},
		() => false
	);
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}

/**
 * The picture of one news item right after it was written. A failure is
 * logged and never blocks the news item; the image stage retries it later.
 */
export async function attachNewsImage(
	deps: PipelineDeps,
	imageDeps: NewsImageDeps,
	news: { _id: unknown; sourceUrl: string }
): Promise<void> {
	try {
		const result = await findNewsMedia(news, imageDeps);
		await deps.models.News.updateOne(
			{ _id: news._id },
			newsMediaUpdate(result, deps.now())
		);
	} catch (error) {
		deps.log(`news: no picture for ${news._id}: ${errorText(error)}`);
	}
}
