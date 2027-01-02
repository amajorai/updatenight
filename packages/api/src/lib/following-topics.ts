import {
	FOLLOWING_GROUP_MAX,
	FOLLOWING_GROUP_NAMES,
	FOLLOWING_ROW_KINDS,
	type FollowingGroup,
	type FollowingRowKind,
	type FollowTopicRef,
} from "@updatenight/types";
import { canonicalTag, tagSpellings } from "@updatenight/types/tags";
import {
	byNewest,
	countRows,
	DATE_FIELD,
	type Filter,
	type FollowingCursor,
	type PlacedRow,
	type Row,
	readRows,
} from "./following-rows.ts";
import { notReported } from "./reported-posts.ts";
import { statsDayOf } from "./view-stats.ts";

/**
 * The topics in Following: tools, news and posts that carry a followed tag,
 * and tools of a followed category. A big topic gets dozens of new tools a
 * day, so several rows of one topic on one day stand as one group and leave
 * the room to the people and publishers.
 */

const DAY_MS = 86_400_000;
/** From this many rows of a topic on a day they stand as one group. */
export const GROUP_FROM = 3;
/** Rows of each kind in one read. They are small: a name and its topics. */
const READ_ROWS = 1000;
/** Reads for one page; a reader who gets that far goes on with the next. */
const MAX_READS = 10;

/** What is read to place and to name a row before it is shown. */
const LIGHT_FIELDS: Record<FollowingRowKind, string> = {
	entry: "name tags categories publishedAt",
	news: "title topics postedAt",
	post: "authorName tags createdAt",
};

/** When the day of a time began in Singapore. */
const dayStart = (time: number) =>
	Date.parse(`${statsDayOf(time)}T00:00:00+08:00`);

const words = (value: unknown): string[] =>
	Array.isArray(value) ? value.map(String) : [];

/**
 * The topic a row stands under: the first followed tag it carries, else the
 * first followed category, as a tag says more. A post has its tags as they
 * were typed, and none is guessed from its text.
 */
export function topicFinder(
	topics: readonly FollowTopicRef[]
): (kind: FollowingRowKind, row: Row) => FollowTopicRef | undefined {
	const tags = topics.filter((topic) => topic.kind === "tag");
	const categories = topics.filter((topic) => topic.kind === "category");
	return (kind, row) => {
		const carried = new Set(
			words(kind === "news" ? row.topics : row.tags).map(canonicalTag)
		);
		const listed = new Set(kind === "entry" ? words(row.categories) : []);
		return (
			tags.find((topic) => carried.has(topic.key)) ??
			categories.find((topic) => listed.has(topic.name))
		);
	};
}

/** The rows of a kind that carry a topic; null when none of them can. */
function topicFilter(
	kind: FollowingRowKind,
	topics: readonly FollowTopicRef[]
): Filter | null {
	const tags = topics.filter((t) => t.kind === "tag").map((t) => t.key);
	const names = topics.filter((t) => t.kind === "category").map((t) => t.name);
	if (kind === "entry") {
		const either = [
			...(tags.length > 0 ? [{ tags: { $in: tags } }] : []),
			...(names.length > 0 ? [{ categories: { $in: names } }] : []),
		];
		return either.length > 0 ? { $or: either } : null;
	}
	if (tags.length === 0) {
		return null;
	}
	return kind === "news"
		? { topics: { $in: tags } }
		: { tags: { $in: tags.flatMap(tagSpellings) } };
}

export interface TopicReader {
	/** Posts not to show this person. */
	hidden: string[];
	/** The people they follow, whose posts are in the feed already. */
	people: string[];
	/** The same for publishers. */
	publishers: string[];
	topics: readonly FollowTopicRef[];
	userId: string;
}

/** Rows that come from the people and publishers stay theirs. */
function notDirect(
	kind: FollowingRowKind,
	{ hidden, people, publishers, userId }: TopicReader
): Filter {
	return kind === "post"
		? { ...notReported(hidden), authorId: { $nin: [...people, userId] } }
		: { brandId: { $nin: publishers } };
}

/**
 * The rows with a followed topic before a time, newest first, and the time
 * down to which they are complete (null: to the end). That time is always the
 * start of a day, so no day is read in part.
 */
async function readBefore(
	reader: TopicReader,
	before: number,
	limit: number
): Promise<{ floor: number | null; rows: PlacedRow[] }> {
	const reads = await Promise.all(
		FOLLOWING_ROW_KINDS.map((kind) => {
			const filter = topicFilter(kind, reader.topics);
			return filter
				? readRows(
						kind,
						{
							...filter,
							...notDirect(kind, reader),
							[DATE_FIELD[kind]]: { $lt: new Date(before) },
						},
						limit,
						LIGHT_FIELDS[kind]
					)
				: [];
		})
	);
	const floors = reads.flatMap((rows) => {
		const oldest = rows.at(-1);
		if (!oldest || rows.length < limit) {
			return [];
		}
		const start = dayStart(oldest.at.getTime());
		// The oldest day may miss rows, unless it is all there is.
		return [start + DAY_MS < before ? start + DAY_MS : start];
	});
	const floor = floors.length > 0 ? Math.max(...floors) : null;
	return {
		floor,
		rows: reads
			.flat()
			.filter((row) => floor === null || row.at.getTime() >= floor)
			.toSorted(byNewest),
	};
}

/** How many things came out under the topics, each counted once. */
export async function countTopicRows(
	reader: TopicReader,
	{ before, from }: { before: Date; from: Date }
): Promise<number> {
	const counts = await Promise.all(
		FOLLOWING_ROW_KINDS.map((kind) => {
			const filter = topicFilter(kind, reader.topics);
			return filter
				? countRows(kind, {
						...filter,
						...notDirect(kind, reader),
						[DATE_FIELD[kind]]: { $gte: from, $lt: before },
					})
				: 0;
		})
	);
	return counts.reduce((sum, count) => sum + count, 0);
}

const nameOf = (row: Row) =>
	String(row.name ?? row.title ?? row.authorName ?? "");

function asGroup(rows: PlacedRow[], topic: FollowTopicRef): FollowingGroup {
	const names = rows.map(({ row }) => nameOf(row)).filter(Boolean);
	return {
		at: rows[0]?.at.toISOString(),
		id: rows[0]?.id ?? "",
		ids: rows.slice(0, FOLLOWING_GROUP_MAX).map((row) => row.id),
		itemKind: rows[0]?.kind ?? "entry",
		kind: "group",
		names: [...new Set(names)].slice(0, FOLLOWING_GROUP_NAMES),
		topic,
		total: rows.length,
	};
}

/** Every row once under its topic, several of one day as a group. */
export function groupByTopic(
	rows: PlacedRow[],
	topics: readonly FollowTopicRef[]
): PlacedRow[] {
	const topicFor = topicFinder(topics);
	const days = new Map<string, { rows: PlacedRow[]; topic: FollowTopicRef }>();
	for (const row of rows) {
		const topic = topicFor(row.kind, row.row);
		if (topic) {
			const day = statsDayOf(row.at.getTime());
			const key = `${day}:${row.kind}:${topic.kind}:${topic.key}`;
			const found = days.get(key) ?? { rows: [], topic };
			found.rows.push(row);
			days.set(key, found);
		}
	}
	return [...days.values()].flatMap(({ rows: same, topic }): PlacedRow[] => {
		const [first] = same;
		return first && same.length >= GROUP_FROM
			? [{ ...first, group: asGroup(same, topic) }]
			: same.map((row) => ({ ...row, from: topic, light: true }));
	});
}

/**
 * The topic rows after the cursor, at least one more than the page needs
 * when there are that many. `horizon` is the time down to which all of them
 * were read; null when that is the end.
 */
export async function topicRows(
	reader: TopicReader,
	{
		asOf,
		cursor,
		limit,
		readLimit = READ_ROWS,
	}: {
		asOf: Date;
		cursor: FollowingCursor | null;
		limit: number;
		/** For tests. */
		readLimit?: number;
	}
): Promise<{ horizon: Date | null; rows: PlacedRow[] }> {
	const found: PlacedRow[] = [];
	// The whole day of the cursor: a group is made of all its rows.
	let before = Math.min(
		asOf.getTime() + 1,
		cursor ? dayStart(cursor.at.getTime()) + DAY_MS : Number.POSITIVE_INFINITY
	);
	for (let turn = 0; turn < MAX_READS && found.length <= limit; turn++) {
		const { floor, rows } = await readBefore(reader, before, readLimit);
		found.push(
			...groupByTopic(rows, reader.topics).filter(
				(row) => !cursor || byNewest(cursor, row) < 0
			)
		);
		if (floor === null) {
			return { horizon: null, rows: found };
		}
		before = floor;
	}
	return { horizon: new Date(before), rows: found };
}
