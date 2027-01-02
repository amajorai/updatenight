import { describe, expect, test } from "bun:test";
import {
	CONTINUE_NEW_MIN,
	CONTINUE_ROWS_MAX,
	READ_ROWS_MIN,
	VISIT_GAP_MS,
} from "@updatenight/types";
import {
	isInView,
	startVisit,
	type Visit,
	visitMarks,
	visitOver,
	withRead,
	withReads,
} from "./visit";

const NOW = Date.parse("2026-12-20T20:00:00.000Z");
/** A row by how many minutes old it is. */
const mark = (minutes: number) => ({
	at: new Date(NOW - minutes * 60_000).toISOString(),
	id: `row-${minutes}`,
});
const BASE = { newest: mark(100), stopped: mark(300) };
const start = (change: Partial<Parameters<typeof startVisit>[0]> = {}) =>
	startVisit({
		above: 10,
		base: BASE,
		count: CONTINUE_NEW_MIN,
		now: NOW,
		reachable: true,
		...change,
	});
const readAll = (visit: Visit, ...minutes: number[]) =>
	minutes.reduce((now, minute) => withRead(now, mark(minute)), visit);

describe("rule 2: what counts as read", () => {
	test("half of the post is enough, less is not", () => {
		expect(isInView({ row: 400, seen: 200, view: 900 })).toBe(true);
		expect(isInView({ row: 400, seen: 199, view: 900 })).toBe(false);
	});

	test("a post taller than the screen counts at half of the screen", () => {
		expect(isInView({ row: 3000, seen: 450, view: 900 })).toBe(true);
		expect(isInView({ row: 3000, seen: 449, view: 900 })).toBe(false);
	});

	test("a card that was put away does not count", () => {
		expect(isInView({ row: 0, seen: 0, view: 900 })).toBe(false);
	});
});

describe("rule 3: both places move together", () => {
	test("not before enough posts were read", () => {
		const visit = readAll(start(), 1, 2);
		expect(visit.ids).toHaveLength(READ_ROWS_MIN - 1);
		expect(visitMarks(visit)).toBeNull();
		// The same post again is not a third one.
		expect(visitMarks(readAll(visit, 2, 1))).toBeNull();
	});

	test("then the lowest one read and the newest one seen", () => {
		expect(visitMarks(readAll(start(), 1, 2, 3))).toEqual({
			newest: mark(1),
			stopped: mark(3),
		});
	});

	test("what was read before the kept place was known counts too", () => {
		const visit = withReads(start(), [mark(1), mark(2)]);
		expect(visitMarks(readAll(visit, 8))).toEqual({
			newest: mark(1),
			stopped: mark(8),
		});
	});

	test("a visit with nothing read before it stays the same", () => {
		const visit = start();
		expect(withReads(visit, [])).toBe(visit);
	});

	test("reading up again does not move where reading stopped", () => {
		expect(visitMarks(readAll(start(), 5, 6, 9, 7, 4))).toEqual({
			newest: mark(4),
			stopped: mark(9),
		});
	});

	test("the newest one seen never goes back to an older post", () => {
		expect(visitMarks(readAll(start(), 310, 320, 330))).toEqual({
			newest: BASE.newest,
			stopped: mark(330),
		});
	});

	test("the first visit ever keeps what it read", () => {
		expect(visitMarks(readAll(start({ base: null }), 1, 2, 3))).toEqual({
			newest: mark(1),
			stopped: mark(3),
		});
	});

	test("a post that changes nothing gives the same visit", () => {
		const visit = readAll(start(), 1, 2, 3, 9);
		expect(withRead(visit, mark(5))).toBe(visit);
	});
});

describe("rule 4: a visit ends after a while away", () => {
	test("at the limit, not before", () => {
		const visit = start();
		expect(visitOver(visit, NOW + VISIT_GAP_MS - 1)).toBe(false);
		expect(visitOver(visit, NOW + VISIT_GAP_MS)).toBe(true);
	});
});

describe("rules 5 and 6: what a visit offers", () => {
	test("the button from enough new posts on", () => {
		expect(start().button).toBe(true);
		expect(start({ count: CONTINUE_NEW_MIN - 1 }).button).toBe(false);
	});

	test("the line from one new post on, above the newest one seen", () => {
		expect(start({ count: 1 }).line).toEqual(BASE.newest);
		expect(start({ count: 0 }).line).toBeNull();
	});

	test("nothing on the first visit, and no button to a place that is gone", () => {
		const first = start({ base: null, count: 50 });
		expect([first.button, first.line]).toEqual([false, null]);
		const gone = start({ reachable: false });
		expect([gone.button, gone.line]).toEqual([false, BASE.newest]);
	});
});

describe("rule 9: a place far down", () => {
	test("keeps its button, and is opened on its own", () => {
		expect(start({ above: CONTINUE_ROWS_MAX - 1 }).far).toBe(false);
		const far = start({ above: CONTINUE_ROWS_MAX });
		expect([far.button, far.far]).toEqual([true, true]);
	});
});
