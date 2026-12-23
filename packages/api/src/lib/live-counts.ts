import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { type ItemType, replyCounts } from "../routes/community-item-routes.ts";
import { OPEN_POST } from "./community-reply-groups.ts";

/** What a count request can ask about: posts and the automatic feed rows. */
export type CountKind = "post" | ItemType;

export interface CountKey {
	id: string;
	key: string;
	kind: CountKind;
}

export interface LiveCounts {
	likeCount: number;
	replyCount: number;
}

/** The most rows one request may ask about: more than any screen shows. */
export const MAX_COUNT_KEYS = 60;

/**
 * How long a row's counts are reused. Every reader with the row on screen
 * asks about it, so a busy row reaches the database once in this time.
 */
export const LIVE_COUNTS_CACHE_MS = 5000;

/** Rows kept at most, so odd ids cannot grow the cache. */
const CACHE_ROWS = 5000;

function isCountKind(value: string): value is CountKind {
	return value === "post" || value === "news" || value === "entry";
}

/** "post:<id>,news:<id>" into the rows it names, wrong ones left out. */
export function parseCountKeys(value: string): CountKey[] {
	const out = new Map<string, CountKey>();
	for (const part of value.split(",")) {
		const [kind = "", id = ""] = part.trim().split(":");
		if (isCountKind(kind) && isObjectId(id)) {
			const key = `${kind}:${id}`;
			out.set(key, { id, key, kind });
		}
	}
	return [...out.values()].slice(0, MAX_COUNT_KEYS);
}

// The database counts the likes: a post's list of likers never leaves it.
const LIKE_COUNT = { $size: { $ifNull: ["$likedBy", []] } };

type Counted = [key: string, counts: LiveCounts];

/** Posts that are gone or hidden are left out. */
async function postCounts(ids: string[]): Promise<Counted[]> {
	if (ids.length === 0) {
		return [];
	}
	const { CommunityPost } = await import("@updatenight/db");
	const rows = await CommunityPost.find({
		_id: { $in: ids },
		...OPEN_POST,
		deletedAt: null,
	})
		.select({ likeCount: LIKE_COUNT, replyCount: 1 })
		.lean<
			(Pick<CommunityPostRecord, "_id"> & {
				likeCount: number;
				replyCount?: number;
			})[]
		>();
	return rows.map((row) => [
		`post:${row._id.toString()}`,
		{ likeCount: row.likeCount, replyCount: row.replyCount ?? 0 },
	]);
}

/** Every row asked about is answered: nobody reacted yet is a zero. */
async function itemCounts(
	items: { id: string; key: string; type: ItemType }[]
): Promise<Counted[]> {
	if (items.length === 0) {
		return [];
	}
	const { ItemReaction } = await import("@updatenight/db");
	const [rows, replies] = await Promise.all([
		ItemReaction.find({
			$or: items.map(({ id, type }) => ({ itemId: id, itemType: type })),
		})
			.select({ itemId: 1, itemType: 1, likeCount: LIKE_COUNT })
			.lean<{ itemId: string; itemType: ItemType; likeCount: number }[]>(),
		replyCounts(items),
	]);
	const likes = new Map(
		rows.map((row) => [`${row.itemType}:${row.itemId}`, row.likeCount])
	);
	return items.map(({ key }) => [
		key,
		{ likeCount: likes.get(key) ?? 0, replyCount: replies.get(key) ?? 0 },
	]);
}

const cache = new Map<string, { at: number; counts: LiveCounts | null }>();

/** Empties the cache; for tests. */
export function clearLiveCountsCache() {
	cache.clear();
}

/**
 * The like and reply counts of the rows on a reader's screen, by key. They
 * are the same for every reader, so the answer never says who liked what.
 */
export async function liveCountsOf(
	keys: CountKey[]
): Promise<Record<string, LiveCounts>> {
	const now = Date.now();
	const isKept = (key: string) => {
		const kept = cache.get(key);
		return kept !== undefined && now - kept.at < LIVE_COUNTS_CACHE_MS;
	};
	const missing = keys.filter(({ key }) => !isKept(key));
	const items = missing.flatMap(({ id, key, kind }) =>
		kind === "post" ? [] : [{ id, key, type: kind }]
	);
	const [posts, rows] = await Promise.all([
		postCounts(
			missing.filter(({ kind }) => kind === "post").map(({ id }) => id)
		),
		itemCounts(items),
	]);
	const fresh = new Map<string, LiveCounts>([...posts, ...rows]);
	const out: Record<string, LiveCounts> = {};
	for (const { key } of keys) {
		const counts =
			fresh.get(key) ?? (isKept(key) ? cache.get(key)?.counts : null);
		if (counts) {
			out[key] = counts;
		}
	}
	if (cache.size + missing.length > CACHE_ROWS) {
		cache.clear();
	}
	for (const { key } of missing) {
		cache.set(key, { at: now, counts: fresh.get(key) ?? null });
	}
	return out;
}
