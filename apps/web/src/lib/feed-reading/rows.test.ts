import { describe, expect, mock, test } from "bun:test";
import { CONTINUE_ROWS_MAX } from "@updatenight/types";
import type { MixedItem } from "@/src/components/community/mixed-items";

// own-handle.ts reads the session; only its plain function is needed here.
mock.module("@/src/lib/auth-client", () => ({ authClient: {} }));

const { countNew, itemMarks, jumpStep, lineRow, rowsBelow, rowToReach } =
	await import("./rows");

const NOW = Date.parse("2026-12-20T20:00:00.000Z");
const at = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const mark = (minutes: number) => ({ at: at(minutes), id: `id-${minutes}` });
const row = (minutes: number, skip = false) => ({
	...mark(minutes),
	key: `post-${minutes}`,
	skip,
});

const post = (id: string, minutes: number, handle = "joost") =>
	({
		kind: "post",
		post: { author: { handle }, createdAt: at(minutes), id },
	}) as unknown as MixedItem;

describe("the rows of a tab", () => {
	test("each stands at its own time, a group at its newest row as one", () => {
		const items = [
			post("p1", 1),
			{
				at: at(2),
				id: "e1",
				ids: ["e1", "e2", "e3"],
				kind: "group",
				total: 3,
			},
			{ kind: "news", story: { _id: "n1", postedAt: at(3) } },
			{ at: at(4), entry: { _id: "e9", sponsored: false }, kind: "entry" },
		] as unknown as MixedItem[];
		expect(itemMarks(items, null)).toEqual([
			{ at: at(1), id: "p1", key: "post-p1", skip: false },
			{ at: at(2), id: "e1", key: "group-e1", skip: false },
			{ at: at(3), id: "n1", key: "news-n1", skip: false },
			{ at: at(4), id: "e9", key: "entry-e9", skip: false },
		]);
	});

	test("own posts and sponsored rows are skipped", () => {
		const items = [
			post("p1", 1, "Petra"),
			{ at: at(2), entry: { _id: "e9", sponsored: true }, kind: "entry" },
		] as unknown as MixedItem[];
		expect(itemMarks(items, "petra").map(({ skip }) => skip)).toEqual([
			true,
			true,
		]);
		expect(itemMarks([post("p1", 1, "petra")], null)[0]?.skip).toBe(false);
	});

	test("a row without a time has no place", () => {
		const items = [
			{ entry: { _id: "e9", sponsored: false }, kind: "entry" },
		] as unknown as MixedItem[];
		expect(itemMarks(items, null)).toEqual([]);
	});
});

describe("rule 5: what is new", () => {
	test("rows by others over the newest one seen", () => {
		const rows = [row(1), row(2, true), row(3), row(10), row(11)];
		expect(countNew(rows, mark(10))).toBe(2);
	});
});

describe("rule 7: a post that is gone", () => {
	test("the first row at or below its time is the place", () => {
		const rows = [row(1), row(9), row(11), row(12)];
		expect(rowToReach(rows, mark(9))?.key).toBe("post-9");
		expect(rowToReach(rows, mark(10))?.key).toBe("post-11");
	});

	test("a row that stands higher again does not pull the reader up", () => {
		// The same id, at the top with a new time.
		const again = { ...row(1), id: mark(10).id };
		expect(rowToReach([again, row(11)], mark(10))?.key).toBe("post-11");
	});

	test("an own post or a sponsored row is never the place", () => {
		expect(rowToReach([row(1), row(10, true), row(11)], mark(10))?.key).toBe(
			"post-11"
		);
		expect(rowToReach([row(1), row(10, true)], mark(10))).toBeNull();
	});
});

describe("rule 6: the line", () => {
	test("stands between the last new row and the newest one seen", () => {
		const rows = [row(1), row(2), row(10), row(11)];
		expect(lineRow(rows, mark(10))?.key).toBe("post-10");
		expect(lineRow(rows, mark(5))?.key).toBe("post-10");
	});

	test("is not there with nothing new above it", () => {
		expect(lineRow([row(10), row(11)], mark(10))).toBeNull();
		expect(lineRow([row(1, true), row(10)], mark(10))).toBeNull();
		expect(lineRow([row(1), row(10)], null)).toBeNull();
	});

	test("waits until its row is loaded", () => {
		expect(lineRow([row(1), row(2)], mark(10))).toBeNull();
	});

	test("counts the new rows of the list above", () => {
		expect(lineRow([row(10)], mark(10), true)?.key).toBe("post-10");
	});
});

describe("rule 9: the way to the place", () => {
	const step = (change: Partial<Parameters<typeof jumpStep>[0]>) =>
		jumpStep({
			done: false,
			far: false,
			rows: [row(1), row(2)],
			status: "idle",
			stopped: mark(10),
			...change,
		});

	test("loads the rows between, then lands", () => {
		expect(step({})).toEqual({ kind: "load" });
		expect(step({ status: "loading" })).toEqual({ kind: "wait" });
		expect(step({ rows: [row(1), row(10)], status: "loading" })).toEqual({
			kind: "land",
			row: row(10),
		});
	});

	test("opens the place on its own past the most rows to load", () => {
		const rows = Array.from({ length: CONTINUE_ROWS_MAX }, () => row(1));
		expect(step({ rows: rows.slice(1) })).toEqual({ kind: "load" });
		expect(step({ rows })).toEqual({ kind: "far" });
		// The server counted them already: nothing is loaded for nothing.
		expect(step({ far: true })).toEqual({ kind: "far" });
	});

	test("lands on the oldest row when all that is older is gone", () => {
		const rows = [row(1), row(2), row(3, true)];
		expect(step({ done: true, rows })).toEqual({ kind: "land", row: row(2) });
		expect(step({ done: true, rows: [] })).toEqual({ kind: "lost" });
	});

	test("says so when a page did not load", () => {
		expect(step({ status: "error" })).toEqual({ kind: "lost" });
	});

	test("the gap closes where the first list reaches the second", () => {
		const tail = [row(10), row(11)];
		expect(rowsBelow([row(1), row(2)], tail)).toBeNull();
		expect(rowsBelow([row(1)], [])).toBeNull();
		expect(rowsBelow([row(1), row(10), row(11)], tail)).toEqual(
			new Set(["post-10", "post-11"])
		);
	});
});
