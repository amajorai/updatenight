/**
 * `bun run bulk media-backfill [--limit N] [--dry-run]`: reads the source of
 * every published story and every tool, skill and MCP server that was stored
 * before the full media lists, and adds the pictures and videos that are
 * missing. Somebody starts it by hand; no schedule runs it. A dry run only
 * counts: it reads no source and writes nothing. `--limit` is the most
 * stories and the most entries of one run, newest first.
 *
 * Nothing a visitor sees is taken away: a story keeps its picture, a look
 * that finds less than the list has keeps the list, and the new copies go
 * under names of their own, so no stored file is written over. Each row that
 * was read carries `mediaCheckedAt`, so a stopped run goes on where it was.
 */
import type { NewsMedia } from "@updatenight/types/news";
import type { SweepOptions } from "../outlets/sweep-parts.ts";
import { fetchSourceContent } from "./content.ts";
import { short } from "./covers-resolve.ts";
import type { Model } from "./deps.ts";
import {
	ENTRY_MEDIA_FIELDS,
	type EntryMediaDeps,
	type EntryMediaRow,
	findEntryMedia,
	saveEntryMedia,
} from "./entry-media.ts";
import type { NewsImageDeps } from "./news-image.ts";
import {
	findNewsMedia,
	type NewsMediaResult,
	newsMediaUpdate,
} from "./news-media.ts";
import { runPool } from "./run-pool.ts";

const AT_ONCE = 4;
const NEWS_KEY_RE = /^news\//;

export const NEWS_TO_READ = {
	status: "published",
	mediaCheckedAt: { $exists: false },
} as const;
export const ENTRIES_TO_READ = {
	status: "published",
	kind: { $ne: "component" },
	mediaCheckedAt: { $exists: false },
} as const;

export interface MediaBackfillDeps {
	Entry: Model;
	/** Loaded for a real run only: a dry run needs no storage settings. */
	loadSources: () => Promise<
		NewsImageDeps & Pick<EntryMediaDeps, "fetchContent">
	>;
	log: (line: string) => void;
	News: Model;
	now: () => Date;
}

/** Rows read, rows that got a new list, and rows to read again. */
export interface MediaCounts {
	changed: number;
	errors: number;
	toRead: number;
}

export interface MediaBackfillResult {
	entries: MediaCounts;
	errors: number;
	news: MediaCounts;
}

interface StoryRow {
	_id: unknown;
	image?: string;
	imageOrigin?: string;
	media?: NewsMedia[];
	sourceUrl: string;
}

/**
 * The update of a story that was stored before: only what it lacks. A story
 * with a picture keeps it as its lead; one that is not in the new list, such
 * as a picture an editor chose, goes in front of the list.
 */
export function storyBackfillUpdate(
	story: StoryRow,
	result: NewsMediaResult,
	now: Date
) {
	const found =
		result.kind === "stored" || result.kind === "skip"
			? (result.media ?? [])
			: [];
	const looked = { $set: { mediaCheckedAt: now } };
	if (found.length === 0) {
		return { changed: false, update: looked };
	}
	if (!(story.image || story.media?.length)) {
		return { changed: true, update: newsMediaUpdate(result, now) };
	}
	const known =
		!story.image ||
		(result.kind === "stored" && result.origin === story.imageOrigin);
	const media: NewsMedia[] =
		known || !story.image
			? found
			: [{ kind: "image", url: story.image }, ...found];
	const onlyPicture = media.length === 1 && media[0]?.kind === "image";
	const shown = story.media?.length ?? 1;
	if (onlyPicture || media.length < shown) {
		return { changed: false, update: looked };
	}
	return {
		changed: true,
		update: { $set: { media, mediaCheckedAt: now } },
	};
}

async function rowsOf<T>(
	model: Model,
	filter: object,
	select: string,
	sort: Record<string, -1>,
	limit?: number
): Promise<T[]> {
	const query = model.find(filter).select(select).sort(sort);
	return await (limit ? query.limit(limit) : query).lean();
}

/** Runs `work` for every row; a row that fails is logged and read again later. */
async function eachRow<T extends { _id: unknown }>(
	rows: T[],
	log: (line: string) => void,
	work: (row: T) => Promise<boolean>
): Promise<MediaCounts> {
	const counts: MediaCounts = { changed: 0, errors: 0, toRead: rows.length };
	await runPool(
		rows,
		AT_ONCE,
		async (row) => {
			try {
				counts.changed += (await work(row)) ? 1 : 0;
			} catch (error) {
				counts.errors++;
				log(`media-backfill: ${row._id} failed: ${short(error)}`);
			}
		},
		() => false
	);
	return counts;
}

async function countRows(
	model: Model,
	filter: object,
	limit = Number.POSITIVE_INFINITY
): Promise<MediaCounts> {
	const waiting: number = await model.countDocuments(filter);
	return { changed: 0, errors: 0, toRead: Math.min(waiting, limit) };
}

async function realDeps(): Promise<MediaBackfillDeps> {
	const { connectMongo, Entry, News } = await import("@updatenight/db");
	await connectMongo();
	return {
		Entry,
		News,
		loadSources: async () => {
			const { env } = await import("@updatenight/env/server");
			const { loadNewsImageDeps } = await import("./news-image.ts");
			return {
				...(await loadNewsImageDeps()),
				fetchContent: (url) =>
					fetchSourceContent(url, { githubToken: env.GITHUB_PUBLIC_TOKEN }),
			};
		},
		log: (line) => console.log(line),
		now: () => new Date(),
	};
}

export async function runMediaBackfill(
	options: SweepOptions = {},
	given?: MediaBackfillDeps
): Promise<MediaBackfillResult> {
	const deps = given ?? (await realDeps());
	const { Entry, log, News } = deps;
	if (options.dryRun) {
		const [news, entries] = await Promise.all([
			countRows(News, NEWS_TO_READ, options.limit),
			countRows(Entry, ENTRIES_TO_READ, options.limit),
		]);
		return { entries, errors: 0, news };
	}
	const sources = await deps.loadSources();
	const images: NewsImageDeps = {
		...sources,
		// Taking a shared picture away from other stories is the news stage's
		// own work; here it is only not used again.
		markSiteDefault: () => Promise.resolve(),
		upload: (bytes, key, type) =>
			sources.upload(bytes, key.replace(NEWS_KEY_RE, "news/all/"), type),
	};
	const stories = await rowsOf<StoryRow>(
		News,
		NEWS_TO_READ,
		"sourceUrl image imageOrigin media",
		{ postedAt: -1, _id: -1 },
		options.limit
	);
	log(`media-backfill: ${stories.length} stories to read`);
	const news = await eachRow(stories, log, async (story) => {
		const { changed, update } = storyBackfillUpdate(
			story,
			await findNewsMedia(story, images),
			deps.now()
		);
		await News.updateOne({ _id: story._id }, update, { timestamps: false });
		return changed;
	});
	const rows = await rowsOf<EntryMediaRow>(
		Entry,
		ENTRIES_TO_READ,
		ENTRY_MEDIA_FIELDS,
		{ publishedAt: -1, _id: -1 },
		options.limit
	);
	log(`media-backfill: ${rows.length} entries to read`);
	const entries = await eachRow(rows, log, async (entry) =>
		saveEntryMedia(
			Entry,
			entry,
			await findEntryMedia(entry, sources),
			deps.now()
		)
	);
	return { entries, errors: news.errors + entries.errors, news };
}
