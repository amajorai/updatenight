import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { type ItemType, replyCounts } from "../routes/community-item-routes.ts";
import { OPEN_POST } from "./community-reply-groups.ts";
import {
	countsKeeper,
	keptCounts,
	type LiveCounts,
} from "./live-counts-cache.ts";
import { rootsWithReactions, shownReactions } from "./reaction-summary.ts";

/** What a count request can ask about: posts and the automatic feed rows. */
export type CountKind = "post" | ItemType;

export interface CountKey {
	id: string;
	key: string;
	kind: CountKind;
}

/** The most rows one request may ask about: more than any screen shows. */
export const MAX_COUNT_KEYS = 60;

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

type CountedPost = Pick<
	CommunityPostRecord,
	| "_id"
	| "allowReactions"
	| "article"
	| "ownerPublic"
	| "reactions"
	| "rootId"
	| "type"
> & { likeCount: number; replyCount?: number };

/** Each reaction and its count, without a word on who chose it. */
function reactionsOf(
	post: CountedPost,
	openRoots: ReadonlySet<string>
): Pick<LiveCounts, "reactions"> {
	// A post only its author may open gives nothing away here.
	const { reactions } =
		post.ownerPublic === false
			? {}
			: shownReactions(post, undefined, openRoots);
	return reactions
		? { reactions: reactions.map(({ count, emoji }) => ({ count, emoji })) }
		: {};
}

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
		.select({
			allowReactions: 1,
			"article.title": 1,
			likeCount: LIKE_COUNT,
			ownerPublic: 1,
			"reactions.emoji": 1,
			replyCount: 1,
			rootId: 1,
			type: 1,
		})
		.lean<CountedPost[]>();
	const openRoots = await rootsWithReactions(rows);
	return rows.map((row) => [
		`post:${row._id.toString()}`,
		{
			likeCount: row.likeCount,
			replyCount: row.replyCount ?? 0,
			...reactionsOf(row, openRoots),
		},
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

/**
 * The like, reply and reaction counts of the rows on a reader's screen, by
 * key. They are the same for every reader, so the answer never says who liked
 * or chose what.
 */
export async function liveCountsOf(
	keys: CountKey[]
): Promise<Record<string, LiveCounts>> {
	const kept = new Map(keys.map(({ key }) => [key, keptCounts(key)]));
	const missing = keys.filter(({ key }) => kept.get(key) === undefined);
	const items = missing.flatMap(({ id, key, kind }) =>
		kind === "post" ? [] : [{ id, key, type: kind }]
	);
	const keep = countsKeeper();
	const [posts, rows] = await Promise.all([
		postCounts(
			missing.filter(({ kind }) => kind === "post").map(({ id }) => id)
		),
		itemCounts(items),
	]);
	const fresh = new Map<string, LiveCounts>([...posts, ...rows]);
	keep(missing.map(({ key }) => [key, fresh.get(key) ?? null]));
	const out: Record<string, LiveCounts> = {};
	for (const { key } of keys) {
		const counts = fresh.get(key) ?? kept.get(key);
		if (counts) {
			out[key] = counts;
		}
	}
	return out;
}
