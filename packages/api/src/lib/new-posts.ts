import type { CommunityPostRecord } from "@updatenight/db";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { notReported } from "./reported-posts.ts";

/** The count stops here; the pill says "99+ new posts" past it. */
export const NEW_POSTS_MAX = 99;

/** How many author faces the pill shows. */
export const NEW_POSTS_AUTHORS = 3;

/**
 * How long one answer is reused. Readers on the same tab ask with the same
 * time (the newest post they show), so most checks never reach the database.
 */
export const NEW_POSTS_CACHE_MS = 10_000;

/** Seconds a browser or proxy may keep an answer. */
export const NEW_POSTS_MAX_AGE = 15;

/** Answers kept at most, so odd `since` values cannot grow the cache. */
const CACHE_ROWS = 500;

/** Rows read to find the faces: enough for three people most of the time. */
const AUTHOR_ROWS = 20;

export interface NewPostsAuthor {
	handle: string;
	name: string;
}

export interface NewPostsAnswer {
	authors: NewPostsAuthor[];
	/** Posts newer than `since`, at most NEW_POSTS_MAX + 1. */
	count: number;
	/** The server clock, so a tab can start counting from now. */
	now: string;
}

type AuthorRow = Pick<CommunityPostRecord, "authorHandle" | "authorName">;

/** The people behind the posts, newest first, each once, at most `max`. */
export function distinctAuthors(
	rows: readonly AuthorRow[],
	max = NEW_POSTS_AUTHORS
): NewPostsAuthor[] {
	const seen = new Set<string>();
	const authors: NewPostsAuthor[] = [];
	for (const row of rows) {
		if (authors.length >= max) {
			break;
		}
		if (row.authorHandle && !seen.has(row.authorHandle)) {
			seen.add(row.authorHandle);
			authors.push({ handle: row.authorHandle, name: row.authorName ?? "" });
		}
	}
	return authors;
}

/** The feed's filter for the posts written after `since`. */
export function newPostsFilter(since: Date, reported: string[]) {
	return {
		...LISTED,
		...THREAD_STARTS,
		...notReported(reported),
		createdAt: { $gt: since },
	};
}

const cache = new Map<string, { at: number; answer: NewPostsAnswer }>();

/** Empties the cache; for tests. */
export function clearNewPostsCache() {
	cache.clear();
}

/**
 * How many feed posts were written after `since`, and the first few of
 * their authors. The count is capped, so it stays one cheap index read.
 */
export async function newPostsSince(
	since: Date,
	reported: string[]
): Promise<NewPostsAnswer> {
	const key = `${since.getTime()}|${reported.toSorted().join(",")}`;
	const now = Date.now();
	const kept = cache.get(key);
	if (kept && now - kept.at < NEW_POSTS_CACHE_MS) {
		return kept.answer;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const filter = newPostsFilter(since, reported);
	const count = await CommunityPost.countDocuments(filter, {
		limit: NEW_POSTS_MAX + 1,
	});
	const rows =
		count > 0
			? await CommunityPost.find(filter)
					.sort({ createdAt: -1 })
					.limit(AUTHOR_ROWS)
					.select("authorHandle authorName")
					.lean<AuthorRow[]>()
			: [];
	const answer = {
		authors: distinctAuthors(rows),
		count,
		now: new Date(now).toISOString(),
	};
	if (cache.size >= CACHE_ROWS) {
		cache.clear();
	}
	cache.set(key, { answer, at: now });
	return answer;
}
