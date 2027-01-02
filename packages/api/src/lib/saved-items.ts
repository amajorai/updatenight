import type { CommunityPostRecord, SavedItemRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	SavedItem,
	SavedItemsPage,
	SavedItemType,
} from "@updatenight/types";
import { isPrivateTo } from "./community-reply-groups.ts";
import { OPEN_POST } from "./community-threads.ts";
import { reportedPostIds } from "./reported-posts.ts";

// The posts and news stories a person saved. Saves of catalog entries, with
// their folders, are in personal-library.ts.

/** The most items one check may ask about: a few feed pages. */
export const MAX_SAVED_ITEMS_CHECK = 60;

/** How many parts of the saves one list request reads past hidden ones. */
const MAX_READS = 5;

/** The list cuts the words of a post; the page shows one line of them. */
const MAX_LIST_TEXT = 600;

export interface ItemRef {
	id: string;
	type: SavedItemType;
}

/** The post or story a request names, or null when it can be neither. */
export function savedItemRef(type: string, id: string): ItemRef | null {
	if (!((type === "news" || type === "post") && isObjectId(id))) {
		return null;
	}
	return { id: id.toLowerCase(), type };
}

const keyOf = ({ id, type }: ItemRef) => `${type}:${id}`;

/** "post:<id>,news:<id>" into the items it names, wrong ones left out. */
export function parseSavedItemKeys(value: string): ItemRef[] {
	const found = new Map<string, ItemRef>();
	for (const key of value.split(",")) {
		const [type = "", id = ""] = key.trim().split(":");
		const item = savedItemRef(type, id);
		if (item) {
			found.set(keyOf(item), item);
		}
	}
	return [...found.values()].slice(0, MAX_SAVED_ITEMS_CHECK);
}

type ListedPost = Pick<
	CommunityPostRecord,
	| "_id"
	| "article"
	| "authorId"
	| "authorName"
	| "body"
	| "createdAt"
	| "ownerPublic"
	| "type"
>;

/** The named posts that the person may read now. */
async function openPosts(ids: string[], userId: string): Promise<ListedPost[]> {
	if (ids.length === 0) {
		return [];
	}
	const { CommunityPost } = await import("@updatenight/db");
	const [posts, reported] = await Promise.all([
		CommunityPost.find({ _id: { $in: ids }, ...OPEN_POST, deletedAt: null })
			.select(
				"article.title authorId authorName body createdAt ownerPublic type"
			)
			.lean<ListedPost[]>(),
		reportedPostIds(userId),
	]);
	const hidden = new Set(reported);
	return posts.filter(
		(post) => !(hidden.has(post._id.toString()) || isPrivateTo(post, userId))
	);
}

interface ListedStory {
	_id: { toString: () => string };
	postedAt: Date;
	sourceName: string;
	summary?: string;
	title: string;
}

async function openStories(ids: string[]): Promise<ListedStory[]> {
	if (ids.length === 0) {
		return [];
	}
	const { News } = await import("@updatenight/db");
	return await News.find({ _id: { $in: ids }, status: "published" })
		.select("postedAt sourceName summary title")
		.lean<ListedStory[]>();
}

function kindOf(post: ListedPost): SavedItem["kind"] {
	if (post.article) {
		return "article";
	}
	return post.type === "reply" ? "reply" : "post";
}

function postItem(post: ListedPost): SavedItem {
	return {
		by: post.authorName,
		id: post._id.toString(),
		kind: kindOf(post),
		postedAt: new Date(post.createdAt).toISOString(),
		text: post.body.slice(0, MAX_LIST_TEXT),
		title: post.article?.title ?? null,
		type: "post",
	};
}

function storyItem(story: ListedStory): SavedItem {
	return {
		by: story.sourceName,
		id: story._id.toString(),
		postedAt: new Date(story.postedAt).toISOString(),
		text: (story.summary ?? "").slice(0, MAX_LIST_TEXT),
		title: story.title,
		type: "news",
	};
}

/** What the saves show now, by key; hidden and deleted items are not in it. */
async function shownItems(
	saves: SavedItemRecord[],
	userId: string
): Promise<Map<string, SavedItem>> {
	const idsOf = (type: SavedItemType) =>
		saves.filter((save) => save.itemType === type).map((save) => save.itemId);
	const [posts, stories] = await Promise.all([
		openPosts(idsOf("post"), userId),
		openStories(idsOf("news")),
	]);
	const items = [...posts.map(postItem), ...stories.map(storyItem)];
	return new Map(items.map((item) => [keyOf(item), item]));
}

/**
 * One part of the list. Items the person cannot read now are passed over, so
 * a part is short only at the end.
 */
async function readPart(
	userId: string,
	{ before, limit }: { before?: string; limit: number }
): Promise<SavedItemsPage> {
	const { SavedItem: Saves } = await import("@updatenight/db");
	const items: SavedItem[] = [];
	let last = before;
	for (let read = 0; read < MAX_READS; read += 1) {
		// One more than asked for tells whether there is a next part.
		const rows = await Saves.find({
			userId,
			...(last ? { _id: { $lt: last } } : {}),
		})
			.sort({ _id: -1 })
			.limit(limit + 1)
			.lean<SavedItemRecord[]>();
		const shown = await shownItems(rows.slice(0, limit), userId);
		for (const row of rows.slice(0, limit)) {
			const item = shown.get(`${row.itemType}:${row.itemId}`);
			last = row._id.toString();
			if (item) {
				items.push(item);
			}
			if (items.length === limit) {
				const isLast = row === rows.at(-1);
				return { items, nextBefore: isLast ? null : last };
			}
		}
		if (rows.length <= limit) {
			return { items, nextBefore: null };
		}
	}
	return { items, nextBefore: last ?? null };
}

/** The saved posts and stories of a person, the last saved first. */
export async function savedItemsPage(
	userId: string,
	query: { before?: string; limit: number }
): Promise<SavedItemsPage> {
	const part = await readPart(userId, query);
	if (query.before) {
		return part;
	}
	if (part.nextBefore === null) {
		return { ...part, total: part.items.length };
	}
	const { SavedItem: Saves } = await import("@updatenight/db");
	return { ...part, total: await Saves.countDocuments({ userId }) };
}

/** Which of the items the person saved, as keys. */
export async function savedItemKeys(
	userId: string,
	refs: ItemRef[]
): Promise<string[]> {
	if (refs.length === 0) {
		return [];
	}
	const { SavedItem: Saves } = await import("@updatenight/db");
	const rows = await Saves.find({
		$or: refs.map(({ id, type }) => ({ itemId: id, itemType: type })),
		userId,
	})
		.select("itemId itemType")
		.lean<Pick<SavedItemRecord, "itemId" | "itemType">[]>();
	return rows.map((row) => `${row.itemType}:${row.itemId}`);
}

/** Saves an item the person can read; false when there is no such item. */
export async function saveItem(userId: string, ref: ItemRef): Promise<boolean> {
	const found =
		ref.type === "news"
			? await openStories([ref.id])
			: await openPosts([ref.id], userId);
	if (found.length === 0) {
		return false;
	}
	const { SavedItem: Saves } = await import("@updatenight/db");
	const save = { itemId: ref.id, itemType: ref.type, userId };
	try {
		await Saves.updateOne(save, { $setOnInsert: save }, { upsert: true });
	} catch (error) {
		// Two requests arrived together, and the other one saved it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	return true;
}

/** Takes a save back, also of an item that is gone by now. */
export async function unsaveItem(userId: string, ref: ItemRef): Promise<void> {
	const { SavedItem: Saves } = await import("@updatenight/db");
	await Saves.deleteOne({ itemId: ref.id, itemType: ref.type, userId });
}
