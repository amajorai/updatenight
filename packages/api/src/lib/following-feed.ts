import type { CommunityPostRecord } from "@updatenight/db";
import { publicPost } from "../routes/community-public-shapes.ts";
import { LISTED } from "../routes/community-visibility.ts";
import { topRepliesOf } from "./community-reply-groups.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { connectedDb } from "./connected-db.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";
import { FEED_ENTRY_FIELDS } from "./entry-list-query.ts";
import { followedTargets } from "./follows.ts";
import { NEWS_LIST_FIELDS } from "./news-list.ts";
import { withOutlets } from "./news-outlets.ts";
import { notReported } from "./reported-posts.ts";

/**
 * Following: the posts of the people a person follows and the entries and
 * news of the publishers they follow, newest first. A page ends at a cursor,
 * the last row it gave, so rows that arrive or go between two pages never
 * repeat a row or skip one.
 */

type Row = Record<string, unknown> & { _id: unknown };
/** A row that may name its maker or outlet, so the brand helpers accept it. */
type Linked = Row & { brandId?: unknown };
type Filter = Record<string, unknown>;

/** The kinds of row, in the order they stand in at the same moment. */
const KINDS = ["post", "entry", "news"] as const;
type Kind = (typeof KINDS)[number];

/** When a row of each kind came out. */
const DATE_FIELD = {
	entry: "publishedAt",
	news: "postedAt",
	post: "createdAt",
} as const satisfies Record<Kind, string>;

/** The last row of a page: the next page starts right after it. */
export interface FollowingCursor {
	at: Date;
	id: string;
	kind: Kind;
}

const CURSOR = /^(\d{1,15})-(post|entry|news)-([0-9a-f]{24})$/;

export function cursorText({ at, id, kind }: FollowingCursor): string {
	return `${at.getTime()}-${kind}-${id}`;
}

/** The cursor of an address, or null when it is not one. */
export function readCursor(text: string): FollowingCursor | null {
	const match = CURSOR.exec(text);
	if (!match) {
		return null;
	}
	const [, time, kind, id] = match;
	return { at: new Date(Number(time)), id: id ?? "", kind: kind as Kind };
}

/** The rows of a kind that stand after the cursor. */
function afterCursor(kind: Kind, cursor: FollowingCursor | null): Filter {
	const field = DATE_FIELD[kind];
	if (!cursor) {
		// An entry that never came out has no date to stand at.
		return { [field]: { $ne: null } };
	}
	const { at, id } = cursor;
	const step = KINDS.indexOf(kind) - KINDS.indexOf(cursor.kind);
	if (step === 0) {
		return {
			$or: [{ [field]: { $lt: at } }, { [field]: at, _id: { $lt: id } }],
		};
	}
	return { [field]: step > 0 ? { $lte: at } : { $lt: at } };
}

interface Dated {
	at: Date;
	id: string;
	kind: Kind;
	row: Row;
}

/** Newest first; at the same moment by kind, then the newest id. */
export function byNewest(
	a: Pick<Dated, "at" | "id" | "kind">,
	b: Pick<Dated, "at" | "id" | "kind">
): number {
	const time = b.at.getTime() - a.at.getTime();
	if (time !== 0) {
		return time;
	}
	const kind = KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind);
	if (kind !== 0) {
		return kind;
	}
	if (a.id === b.id) {
		return 0;
	}
	return a.id < b.id ? 1 : -1;
}

const dated = (kind: Kind, rows: Row[]): Dated[] =>
	rows.map((row) => ({
		at: new Date(row[DATE_FIELD[kind]] as Date | string),
		id: String(row._id),
		kind,
		row,
	}));

const newest = (kind: Kind) =>
	({ [DATE_FIELD[kind]]: -1, _id: -1 }) as Record<string, -1>;

interface FollowingInput {
	cursor: FollowingCursor | null;
	/** Posts not to show this person. */
	hidden: string[];
	limit: number;
	userId: string;
}

/**
 * One row past the limit of each kind, which is enough to fill the page and
 * to know if another one follows.
 */
async function nextRows(
	{ cursor, hidden, limit }: FollowingInput,
	people: string[],
	publishers: string[]
): Promise<Dated[]> {
	const { CommunityPost, Entry, News } = await connectedDb();
	const [posts, entries, stories] = await Promise.all([
		people.length > 0
			? (CommunityPost.find({
					...LISTED,
					...THREAD_STARTS,
					...notReported(hidden),
					...afterCursor("post", cursor),
					authorId: { $in: people },
				})
					.sort(newest("post"))
					.limit(limit + 1)
					.lean() as unknown as Promise<Row[]>)
			: [],
		publishers.length > 0
			? (Entry.find({
					...afterCursor("entry", cursor),
					brandId: { $in: publishers },
					kind: { $ne: "component" },
					status: "published",
				})
					.sort(newest("entry"))
					.limit(limit + 1)
					.select(`${FEED_ENTRY_FIELDS} publishedAt`)
					.lean() as unknown as Promise<Row[]>)
			: [],
		publishers.length > 0
			? (News.find({
					...afterCursor("news", cursor),
					brandId: { $in: publishers },
					status: "published",
				})
					.sort(newest("news"))
					.limit(limit + 1)
					.select(`${NEWS_LIST_FIELDS} brandId`)
					.lean() as unknown as Promise<Row[]>)
			: [],
	]);
	return [
		...dated("post", posts),
		...dated("entry", entries),
		...dated("news", stories),
	].toSorted(byNewest);
}

export type FollowingItem =
	| { entry: Row; kind: "entry" }
	| { kind: "news"; story: Row }
	| {
			kind: "post";
			post: ReturnType<typeof publicPost> & {
				topReply: ReturnType<typeof publicPost> | null;
			};
	  };

/** The rows of a page as the other feeds answer them. */
async function asItems(
	page: Dated[],
	{ hidden, userId }: FollowingInput
): Promise<FollowingItem[]> {
	const rowsOf = (kind: Kind) =>
		page.filter((item) => item.kind === kind).map((item) => item.row);
	const posts = rowsOf("post") as unknown as CommunityPostRecord[];
	const entries = rowsOf("entry") as Linked[];
	const [brands, stories, tops] = await Promise.all([
		entryBrandsOf(entries),
		withOutlets(rowsOf("news") as Linked[]),
		topRepliesOf(posts, hidden, userId),
	]);
	const items = new Map<string, FollowingItem>();
	for (const post of posts) {
		const id = post._id.toString();
		items.set(id, {
			kind: "post",
			post: { ...publicPost(post, userId), topReply: tops.get(id) ?? null },
		});
	}
	for (const entry of withEntryBrandsFrom(entries, brands)) {
		items.set(String(entry._id), { entry: entry as Row, kind: "entry" });
	}
	for (const story of stories as Row[]) {
		items.set(String(story._id), { kind: "news", story });
	}
	return page.flatMap((row) => items.get(row.id) ?? []);
}

/** One page of Following for a signed-in person. */
export async function followingPage(input: FollowingInput): Promise<{
	/** How many people and publishers they follow. */
	following: number;
	items: FollowingItem[];
	/** The cursor of the next page, null at the end. */
	next: string | null;
}> {
	const follows = await followedTargets(input.userId);
	const ids = (kind: string) =>
		follows.filter((f) => f.targetKind === kind).map((f) => f.targetId);
	const rows = await nextRows(input, ids("person"), ids("publisher"));
	const page = rows.slice(0, input.limit);
	const last = page.at(-1);
	return {
		following: follows.length,
		items: await asItems(page, input),
		next: last && rows.length > page.length ? cursorText(last) : null,
	};
}
