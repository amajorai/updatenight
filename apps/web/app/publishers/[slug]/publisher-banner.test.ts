import { describe, expect, test } from "bun:test";
import { collageRows } from "./publisher-banner";

const pictures = (count: number) =>
	Array.from({ length: count }, (_, i) => `https://img.example/${i}.webp`);

describe("collageRows", () => {
	test("few pictures fill three rows wide enough to loop", () => {
		const rows = collageRows(pictures(7));
		expect(rows).toHaveLength(3);
		for (const row of rows) {
			expect(row.length).toBe(12);
		}
		// Each row starts from another picture, so the rows do not line up.
		expect(new Set(rows.map((row) => row[0]?.src)).size).toBe(3);
	});

	test("many pictures are dealt out once each", () => {
		const rows = collageRows(pictures(66));
		expect(rows.map((row) => row.length)).toEqual([22, 22, 22]);
		expect(new Set(rows.flat().map((tile) => tile.src)).size).toBe(66);
	});

	test("every tile has its own key", () => {
		const ids = collageRows(pictures(9))
			.flat()
			.map((tile) => tile.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
