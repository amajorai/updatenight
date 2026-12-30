import { describe, expect, test } from "bun:test";
import type { CommunityPost, ProfileReply } from "@updatenight/types";
import {
	allRows,
	firstRows,
	olderRowsPath,
	type PersonRows,
	rowId,
	rowsCursor,
	withFirstRows,
	withOlderRows,
} from "./person-rows";

/** A post made `index` minutes in; a later one is newer. */
const post = (index: number, more: Partial<CommunityPost> = {}) =>
	({
		createdAt: new Date(index * 60_000).toISOString(),
		id: `p${index}`,
		...more,
	}) as CommunityPost;

/** The posts `from` down to `to`. */
const posts = (from: number, to: number) =>
	Array.from({ length: from - to + 1 }, (_, step) => post(from - step));

const ids = (rows: PersonRows<CommunityPost>) => allRows(rows).map(rowId);
const idsOf = (rows: CommunityPost[]) => rows.map(rowId);

/** The posts 9 to 7 the page came with, and 6 to 4 from Show more. */
const opened = () => {
	const start = firstRows(posts(9, 7), 9);
	return withOlderRows(start, rowsCursor(start), {
		items: posts(6, 4),
		more: true,
	});
};

describe("a list on a person's page", () => {
	test("has more while its tab counts more than it shows", () => {
		expect(firstRows(posts(3, 1), 3).more).toBe(false);
		expect(firstRows(posts(4, 2), 4).more).toBe(true);
	});

	test("goes on under the last row until the last read", () => {
		const rows = opened();
		expect(ids(rows)).toEqual(idsOf(posts(9, 4)));
		expect(rows.more).toBe(true);
		const last = withOlderRows(rows, rowsCursor(rows), {
			items: posts(3, 1),
			more: false,
		});
		expect(ids(last)).toEqual(idsOf(posts(9, 1)));
		expect(last.more).toBe(false);
	});

	test("reads on after the last published row, not a held one", () => {
		const held = post(1, { held: { reason: "spam" } });
		const start = firstRows([...posts(9, 7), held], 10);
		expect(rowsCursor(start)).toBe(`${7 * 60_000}_p7`);
		const rows = withOlderRows(start, rowsCursor(start), {
			items: posts(6, 4),
			more: true,
		});
		expect(ids(rows)).toEqual([...idsOf(posts(9, 4)), "p1"]);
	});

	test("shows nothing twice and keeps two posts of one moment in order", () => {
		const start = firstRows([post(9), post(8)], 5);
		const rows = withOlderRows(start, rowsCursor(start), {
			items: [post(8), post(7, { id: "b" }), post(7, { id: "a" })],
			more: false,
		});
		expect(ids(rows)).toEqual(["p9", "p8", "b", "a"]);
	});

	test("goes by the reply of a reply, not by what it answers", () => {
		const reply = {
			item: null,
			parent: post(1),
			reply: post(5, { type: "reply" }),
		} as ProfileReply;
		expect(rowsCursor(firstRows([reply], 2))).toBe(`${5 * 60_000}_p5`);
	});
});

describe("the page read again", () => {
	test("keeps what Show more added, with the rows that were pushed out", () => {
		const rows = withFirstRows(opened(), posts(11, 9), 11);
		expect(ids(rows)).toEqual(idsOf(posts(11, 4)));
		expect(rows.more).toBe(true);
	});

	test("lets go of a row that is no longer there", () => {
		const first = [post(9), post(7), post(6)];
		expect(ids(withFirstRows(opened(), first, 8))).toEqual([
			"p9",
			"p7",
			"p6",
			"p5",
			"p4",
		]);
	});

	test("starts over when rows between the two are missing", () => {
		const rows = withFirstRows(opened(), posts(20, 18), 20);
		expect(ids(rows)).toEqual(idsOf(posts(20, 18)));
		expect(rows.more).toBe(true);
	});

	test("starts over when the new first rows are all there is", () => {
		const rows = withFirstRows(opened(), posts(9, 8), 2);
		expect(ids(rows)).toEqual(["p9", "p8"]);
		expect(rows.more).toBe(false);
	});

	test("leaves out an answer that was asked for the list before", () => {
		const start = firstRows(posts(9, 7), 9);
		const again = withFirstRows(start, posts(20, 18), 20);
		const late = { items: posts(6, 4), more: true };
		expect(withOlderRows(again, rowsCursor(start), late)).toBe(again);
	});
});

describe("olderRowsPath", () => {
	test("names the person, the list and the last row", () => {
		expect(olderRowsPath("ada", "posts", "60_p1")).toBe(
			"/api/community/people/ada/posts?after=60_p1"
		);
		expect(olderRowsPath("ada", "replies", null)).toBe(
			"/api/community/people/ada/replies"
		);
	});
});
