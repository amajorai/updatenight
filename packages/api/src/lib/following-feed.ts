import type { FollowingRowKind } from "@updatenight/types";
import { topicsOf } from "./follow-topics.ts";
import {
	afterCursor,
	asItems,
	byNewest,
	cursorText,
	endOf,
	type FollowingCursor,
	type FollowingItem,
	type PlacedRow,
	readRows,
} from "./following-rows.ts";
import { topicFinder, topicRows } from "./following-topics.ts";
import { followedTargets } from "./follows.ts";
import { notReported } from "./reported-posts.ts";

/**
 * Following: the posts of the people a person follows, the entries and news
 * of the publishers they follow, and what comes out under the topics they
 * follow (following-topics.ts), newest first. A page ends at a cursor, the
 * last row it gave, so rows that arrive or go between two pages never repeat
 * a row or skip one.
 */

interface FollowingInput {
	cursor: FollowingCursor | null;
	/** Posts not to show this person. */
	hidden: string[];
	limit: number;
	userId: string;
}

/**
 * The rows of people and publishers: one past the limit of each kind, which
 * is enough to fill the page and to know if another one follows.
 */
async function directRows(
	{ cursor, hidden, limit }: FollowingInput,
	people: string[],
	publishers: string[]
): Promise<PlacedRow[]> {
	const ofPublishers = (kind: FollowingRowKind) =>
		publishers.length > 0
			? readRows(
					kind,
					{ ...afterCursor(kind, cursor), brandId: { $in: publishers } },
					limit + 1
				)
			: [];
	const rows = await Promise.all([
		people.length > 0
			? readRows(
					"post",
					{
						...notReported(hidden),
						...afterCursor("post", cursor),
						authorId: { $in: people },
					},
					limit + 1
				)
			: [],
		ofPublishers("entry"),
		ofPublishers("news"),
	]);
	return rows.flat();
}

/** Single topic rows were read with their names only: the page needs all. */
async function wholeRows(page: PlacedRow[]): Promise<PlacedRow[]> {
	const light = page.filter((row) => row.light);
	const idsOf = (kind: FollowingRowKind) =>
		light.filter((row) => row.kind === kind).map((row) => row.id);
	const kinds = [...new Set(light.map((row) => row.kind))];
	const read = await Promise.all(
		kinds.map((kind) => {
			const ids = idsOf(kind);
			return readRows(kind, { _id: { $in: ids } }, ids.length);
		})
	);
	const whole = new Map(read.flat().map((row) => [row.id, row.row]));
	return page.flatMap((row) => {
		const full = row.light ? whole.get(row.id) : row.row;
		return full ? [{ ...row, row: full }] : [];
	});
}

/** One page of Following for a signed-in person. */
export async function followingPage(input: FollowingInput): Promise<{
	/** How many people, publishers and topics they follow. */
	following: number;
	items: FollowingItem[];
	/** The cursor of the next page, null at the end. */
	next: string | null;
}> {
	const { cursor, hidden, limit, userId } = input;
	const follows = await followedTargets(userId);
	const ids = (kind: string) =>
		follows.filter((f) => f.targetKind === kind).map((f) => f.targetId);
	const people = ids("person");
	const publishers = ids("publisher");
	const topics = topicsOf(follows);
	const asOf = cursor?.asOf ?? new Date();
	const [direct, topical] = await Promise.all([
		directRows(input, people, publishers),
		topics.length > 0
			? topicRows(
					{ hidden, people, publishers, topics, userId },
					{ asOf, cursor, limit }
				)
			: { horizon: null, rows: [] },
	]);
	const topicFor = topicFinder(topics);
	const { horizon } = topical;
	const rows = [
		...direct
			// Past the horizon a topic row could still be missing before it.
			.filter((row) => !horizon || row.at >= horizon)
			.map((row) => ({ ...row, from: topicFor(row.kind, row.row) })),
		...topical.rows,
	].toSorted(byNewest);
	const page = rows.slice(0, limit);
	const more = rows.length > page.length ? page.at(-1) : undefined;
	const end = more ?? (horizon ? endOf(horizon) : null);
	return {
		following: follows.length,
		items: await asItems(await wholeRows(page), input),
		next: end
			? cursorText({
					...(topics.length > 0 ? { asOf } : {}),
					at: end.at,
					id: end.id,
					kind: end.kind,
				})
			: null,
	};
}

/** The rows of a group, in the order of its ids. What is gone is left out. */
export async function followingGroup({
	hidden,
	ids,
	kind,
	userId,
}: {
	hidden: string[];
	ids: string[];
	kind: FollowingRowKind;
	userId: string;
}): Promise<FollowingItem[]> {
	const asked = ids.filter((id) => !hidden.includes(id));
	const rows = await readRows(kind, { _id: { $in: asked } }, asked.length);
	return await asItems(
		rows.toSorted((a, b) => asked.indexOf(a.id) - asked.indexOf(b.id)),
		{ hidden, userId }
	);
}
