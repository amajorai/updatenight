import { describe, expect, it } from "bun:test";
import { uniqueBy } from "./unique-by";

describe("uniqueBy", () => {
	it("keeps the first of rows with the same key, in order", () => {
		const rows = [
			{ id: "a", page: 1 },
			{ id: "b", page: 1 },
			{ id: "a", page: 2 },
			{ id: "c", page: 2 },
		];
		expect(uniqueBy(rows, (row) => row.id)).toEqual([
			{ id: "a", page: 1 },
			{ id: "b", page: 1 },
			{ id: "c", page: 2 },
		]);
	});
});
