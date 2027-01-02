import { describe, expect, it } from "bun:test";
import { drawsTheSame } from "@updatenight/ui/components/data-grid/cells/data-grid-cell";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";

interface Row {
	tool: string;
	toolId: string;
}

const CELL = {
	columnId: "toolId",
	isEditing: false,
	isFocused: false,
	isSelected: false,
	readOnly: false,
	rowHeight: "short",
	rowIndex: 0,
};

const cellOf = (row: Row, more = {}) =>
	({
		...CELL,
		cell: { row: { original: row } },
		...more,
	}) as unknown as DataGridCellProps<Row>;

describe("drawsTheSame", () => {
	it("leaves a cell of the same row as it is", () => {
		const row = { tool: "Fjord Notes", toolId: "1" };
		expect(drawsTheSame(cellOf(row), cellOf(row))).toBe(true);
	});

	it("draws again when another field of the row changed", () => {
		const before = { tool: "", toolId: "1" };
		const after = { tool: "Fjord Notes", toolId: "1" };
		expect(drawsTheSame(cellOf(before), cellOf(after))).toBe(false);
	});

	it("draws again when the cell gets the focus", () => {
		const row = { tool: "Fjord Notes", toolId: "1" };
		expect(drawsTheSame(cellOf(row), cellOf(row, { isFocused: true }))).toBe(
			false
		);
	});
});
