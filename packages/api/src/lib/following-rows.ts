import type { CommunityPostRecord } from "@updatenight/db";
import {
	FOLLOWING_ROW_KINDS,
	type FollowingGroup,
	type FollowingRowKind,
	type FollowTopicRef,
} from "@updatenight/types";
import { publicPost } from "../routes/community-public-shapes.ts";
import { LISTED } from "../routes/community-visibility.ts";
import { topRepliesOf } from "./community-reply-groups.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { connectedDb } from "./connected-db.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";
import { FEED_ENTRY_FIELDS } from "./entry-list-query.ts";
import { NEWS_LIST_FIELDS } from "./news-list.ts";
import { withOutlets } from "./news-outlets.ts";

/**
 * The rows of Following: their order, the cursor between two pages, how they
 * are read and how they are answered. What goes in is up to
 * following-feed.ts and following-topics.ts.
 */

export type Row = Record<string, unknown> & { _id: unknown };
/** A row that may name its maker or outlet, so the brand helpers accept it. */
type Linked = Row & { brandId?: unknown };
export type Filter = Record<string, unknown>;
type Kind = FollowingRowKind;

/** When a row of each kind came out. */
export const DATE_FIELD = {
	entry: "publishedAt",
	news: "postedAt",
	post: "createdAt",
} as const satisfies Record<Kind, string>;

/** A place in the feed. */
export interface FollowingPlace {
	at: Date;
	id: string;
	kind: Kind;
}

/** The last row of a page: the next page starts right after it. */
export interface FollowingCursor extends FollowingPlace {
	/**
	 * When the first page was read. Groups count rows up to then, so one that
	 * gets new rows while the reader goes on keeps its place.
	 */
	asOf?: Date;
}

const CURSOR = /^(\d{1,15})-(post|entry|news)-([0-9a-f]{24})(?:-(\d{1,15}))?$/;

export function cursorText({ asOf, at, id, kind }: FollowingCursor): string {
	const place = `${at.getTime()}-${kind}-${id}`;
	return asOf ? `${place}-${asOf.getTime()}` : place;
}

/** The cursor of an address, or null when it is not one. */
export function readCursor(text: string): FollowingCursor | null {
	const match = CURSOR.exec(text);
	if (!match) {
		return null;
	}
	const [, time, kind, id, asOf] = match;
	return {
		...(asOf ? { asOf: new Date(Number(asOf)) } : {}),
		at: new Date(Number(time)),
		id: id ?? "",
		kind: kind as Kind,
	};
}

/** The place after every row of `at` and later. */
export const endOf = (at: Date): FollowingPlace => ({
	at,
	id: "0".repeat(24),
	kind: "news",
});

/** The rows of a kind that stand after the cursor. */
export function afterCursor(
	kind: Kind,
	cursor: FollowingCursor | null
): Filter {
	const field = DATE_FIELD[kind];
	if (!cursor) {
		// An entry that never came out has no date to stand at.
		return { [field]: { $ne: null } };
	}
	const { at, id } = cursor;
	const step =
		FOLLOWING_ROW_KINDS.indexOf(kind) -
		FOLLOWING_ROW_KINDS.indexOf(cursor.kind);
	if (step === 0) {
		return {
			$or: [{ [field]: { $lt: at } }, { [field]: at, _id: { $lt: id } }],
		};
	}
	return { [field]: step > 0 ? { $lte: at } : { $lt: at } };
}

/** A row in its place, or a group in the place of its newest row. */
export interface PlacedRow extends FollowingPlace {
	/** The followed topic it carries. */
	from?: FollowTopicRef;
	group?: FollowingGroup;
	/** Only its name and topics were read so far. */
	light?: boolean;
	row: Row;
}

/** Newest first; at the same moment by kind, then the newest id. */
export function byNewest(a: FollowingPlace, b: FollowingPlace): number {
	const time = b.at.getTime() - a.at.getTime();
	if (time !== 0) {
		return time;
	}
	const kind =
		FOLLOWING_ROW_KINDS.indexOf(a.kind) - FOLLOWING_ROW_KINDS.indexOf(b.kind);
	if (kind !== 0) {
		return kind;
	}
	if (a.id === b.id) {
		return 0;
	}
	return a.id < b.id ? 1 : -1;
}

/** What every reader may see of a kind; reported posts are up to the caller. */
export const LISTED_ROWS: Record<Kind, Filter> = {
	entry: { kind: { $ne: "component" }, status: "published" },
	news: { status: "published" },
	post: { ...LISTED, ...THREAD_STARTS },
};

/** What an answered row is made of; a post is read whole. */
const ROW_FIELDS: Record<Kind, string> = {
	entry: `${FEED_ENTRY_FIELDS} publishedAt`,
	news: `${NEWS_LIST_FIELDS} brandId`,
	post: "",
};

interface RowQuery {
	lean(): Promise<Row[]>;
	limit(count: number): RowQuery;
	select(fields: string): RowQuery;
	sort(order: Record<string, -1>): RowQuery;
}

interface RowSource {
	countDocuments(filter: Filter): Promise<number>;
	find(filter: Filter): RowQuery;
}

async function sourceOf(kind: Kind): Promise<RowSource> {
	const { CommunityPost, Entry, News } = await connectedDb();
	const models = { entry: Entry, news: News, post: CommunityPost };
	return models[kind] as unknown as RowSource;
}

export async function countRows(kind: Kind, filter: Filter): Promise<number> {
	const source = await sourceOf(kind);
	return await source.countDocuments({ ...LISTED_ROWS[kind], ...filter });
}

/** The newest rows of a kind that match, in their places. */
export async function readRows(
	kind: Kind,
	filter: Filter,
	limit: number,
	fields: string = ROW_FIELDS[kind]
): Promise<PlacedRow[]> {
	const source = await sourceOf(kind);
	const field = DATE_FIELD[kind];
	const query = source
		.find({ ...LISTED_ROWS[kind], ...filter })
		.sort({ [field]: -1, _id: -1 })
		.limit(limit);
	const rows = await (fields ? query.select(fields) : query).lean();
	return rows.map((row) => ({
		at: new Date(row[field] as Date | string),
		id: String(row._id),
		kind,
		row,
	}));
}

type PublicPost = ReturnType<typeof publicPost>;

/** A row of the other feeds, with the followed topic it carries. */
export type FollowingRow = { from?: FollowTopicRef } & (
	| { entry: Row; kind: "entry" }
	| { kind: "news"; story: Row }
	| { kind: "post"; post: PublicPost & { topReply: PublicPost | null } }
);

export type FollowingItem = FollowingGroup | FollowingRow;

/** The rows of a page as the other feeds answer them. */
export async function asItems(
	page: PlacedRow[],
	{ hidden, userId }: { hidden: string[]; userId: string }
): Promise<FollowingItem[]> {
	const rowsOf = (kind: Kind) =>
		page
			.filter((item) => item.kind === kind && !item.group)
			.map((item) => item.row);
	const posts = rowsOf("post") as unknown as CommunityPostRecord[];
	const entries = rowsOf("entry") as Linked[];
	const [brands, stories, tops] = await Promise.all([
		entryBrandsOf(entries),
		withOutlets(rowsOf("news") as Linked[]),
		topRepliesOf(posts, hidden, userId),
	]);
	const items = new Map<string, FollowingRow>();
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
	return page.flatMap(({ from, group, id }): FollowingItem[] => {
		if (group) {
			return [group];
		}
		const item = items.get(id);
		return item ? [from ? { ...item, from } : item] : [];
	});
}
