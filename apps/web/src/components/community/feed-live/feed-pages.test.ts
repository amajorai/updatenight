import { describe, expect, test } from "bun:test";
import { withFreshTop } from "./feed-pages";

interface Row {
	id: string;
	likes?: number;
}

const SIZE = 3;
const keyOf = (row: Row) => row.id;
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));
const idsOf = ({ items }: { items: Row[] }) => items.map(keyOf);

const TWO_PAGES = {
	items: rows("a", "b", "c", "d", "e", "f"),
	more: true,
	page: 2,
};

describe("the first page of the feed arrives again", () => {
	test("a new post goes on top and the pages below stay", () => {
		const next = withFreshTop(TWO_PAGES, rows("new", "a", "b"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["new", "a", "b", "c", "d", "e", "f"]);
		expect(next.page).toBe(2);
		expect(next.more).toBe(true);
	});

	test("a row it has again shows as it is now", () => {
		const fresh = [{ id: "a", likes: 4 }, ...rows("b", "c")];
		const next = withFreshTop(TWO_PAGES, fresh, SIZE, keyOf);
		expect(next.items[0]).toEqual({ id: "a", likes: 4 });
		expect(next.items).toHaveLength(6);
	});

	test("with only the first page loaded it takes its place", () => {
		const first = { items: rows("a", "b", "c"), more: true, page: 1 };
		const next = withFreshTop(first, rows("new", "a", "b"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["new", "a", "b"]);
		expect(next.page).toBe(1);
	});

	test("it starts over when it does not reach the old rows", () => {
		const next = withFreshTop(TWO_PAGES, rows("x", "y", "z"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["x", "y", "z"]);
		expect(next.page).toBe(1);
	});
});
