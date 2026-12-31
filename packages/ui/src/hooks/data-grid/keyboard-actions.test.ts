import { describe, expect, it } from "bun:test";
import {
	deleteSelectedRows,
	isRowEdge,
} from "@updatenight/ui/hooks/data-grid/keyboard-actions";

type DeleteParams = Parameters<typeof deleteSelectedRows>[0];

/** Runs Ctrl + Delete on a list that is sorted the other way round. */
function deleteFrom(state: {
	focusedCell?: { columnId: string; rowIndex: number };
	rowSelection?: Record<string, boolean>;
}): number[] {
	let asked: number[] = [];
	const rows = [
		{ id: "c", index: 2 },
		{ id: "b", index: 1 },
		{ id: "a", index: 0 },
	];
	deleteSelectedRows({
		currentState: {
			focusedCell: null,
			rowSelection: {},
			selectionState: { selectedCells: new Set() },
			...state,
		},
		event: { preventDefault: () => undefined },
		onRowsDelete: (indices: number[]) => {
			asked = indices;
			return Promise.resolve();
		},
		tableRef: { current: { getRowModel: () => ({ rows }) } },
	} as unknown as DeleteParams);
	return asked;
}

describe("Ctrl + Delete in a sorted list", () => {
	it("takes the ticked rows by their place on the screen", () => {
		expect(deleteFrom({ rowSelection: { a: true } })).toEqual([2]);
		expect(deleteFrom({ rowSelection: { b: true, c: true } })).toEqual([0, 1]);
	});

	it("takes the row of the focused cell when none is ticked", () => {
		expect(
			deleteFrom({ focusedCell: { columnId: "name", rowIndex: 1 } })
		).toEqual([1]);
	});

	it("does nothing without a row", () => {
		expect(deleteFrom({})).toEqual([]);
	});
});

describe("the end of a row", () => {
	const edge = (columnId: string, direction: "left" | "right", isRtl = false) =>
		isRowEdge({
			direction,
			from: { columnId, rowIndex: 3 },
			isRtl,
			navigableColumnIds: ["name", "slug", "website"],
		});

	it("is the last cell going forward and the first going back", () => {
		expect(edge("website", "right")).toBe(true);
		expect(edge("name", "left")).toBe(true);
		expect(edge("slug", "right")).toBe(false);
		expect(edge("slug", "left")).toBe(false);
	});

	it("turns around where the writing runs from right to left", () => {
		expect(edge("website", "left", true)).toBe(true);
		expect(edge("name", "right", true)).toBe(true);
		expect(edge("name", "left", true)).toBe(false);
	});
});
