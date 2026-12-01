import { describe, expect, test } from "bun:test";
import {
	formatCellCount,
	getClearedCellUpdates,
	getPasteUpdates,
} from "@updatenight/ui/lib/data-grid/clipboard";
import {
	parsePastedValue,
	serializeCellValue,
} from "@updatenight/ui/lib/data-grid/clipboard-values";
import type { CellOpts } from "@updatenight/ui/lib/data-grid/types";

const OPTIONS = [
	{ value: "draft", label: "Draft" },
	{ value: "live", label: "Live" },
	{ value: "42", label: "Answer" },
];
const SELECT: CellOpts = { variant: "select", options: OPTIONS };
const MULTI: CellOpts = { variant: "multi-select", options: OPTIONS };
const FILE = { id: "f1", name: "a.pdf", size: 10, type: "application/pdf" };

function pasted(text: string, cellOpts?: CellOpts) {
	return parsePastedValue(text, cellOpts);
}

describe("parsePastedValue", () => {
	test("an empty field clears the cell with its empty value", () => {
		expect(pasted("", { variant: "number" })).toEqual({
			skip: false,
			value: null,
		});
		expect(pasted("", { variant: "checkbox" })).toEqual({
			skip: false,
			value: false,
		});
		expect(pasted("", MULTI)).toEqual({ skip: false, value: [] });
		expect(pasted("", { variant: "file" })).toEqual({
			skip: false,
			value: [],
		});
		expect(pasted("")).toEqual({ skip: false, value: "" });
	});

	test("numbers, booleans and options are parsed or skipped", () => {
		expect(pasted("3.5", { variant: "number" })).toEqual({
			skip: false,
			value: 3.5,
		});
		expect(pasted("abc", { variant: "number" })).toEqual({ skip: true });
		expect(pasted("Yes", { variant: "checkbox" })).toEqual({
			skip: false,
			value: true,
		});
		expect(pasted("maybe", { variant: "checkbox" })).toEqual({ skip: true });
		expect(pasted("live", SELECT)).toEqual({ skip: false, value: "live" });
		expect(pasted("Draft", SELECT)).toEqual({ skip: false, value: "draft" });
		expect(pasted("gone", SELECT)).toEqual({ skip: true });
	});

	test("multi-select reads JSON lists, comma lists and a single value", () => {
		expect(pasted('["draft","live"]', MULTI)).toEqual({
			skip: false,
			value: ["draft", "live"],
		});
		expect(pasted("Draft, unknown", MULTI)).toEqual({
			skip: false,
			value: ["draft"],
		});
		// A value that is also valid JSON (a number) is still read as one option
		expect(pasted("42", MULTI)).toEqual({ skip: false, value: ["42"] });
		expect(pasted("nope", MULTI)).toEqual({ skip: true });
	});

	test("dates are stored as local YYYY-MM-DD", () => {
		expect(pasted("2026-11-30", { variant: "date" })).toEqual({
			skip: false,
			value: "2026-11-30",
		});
		expect(pasted("not a date", { variant: "date" })).toEqual({ skip: true });
	});

	test("files and URLs are validated", () => {
		expect(pasted(JSON.stringify([FILE]), { variant: "file" })).toEqual({
			skip: false,
			value: [FILE],
		});
		expect(pasted("a.pdf", { variant: "file" })).toEqual({ skip: true });
		expect(pasted("https://example.com/a", { variant: "url" })).toEqual({
			skip: false,
			value: "https://example.com/a",
		});
		expect(pasted("example.com", { variant: "url" })).toEqual({
			skip: false,
			value: "example.com",
		});
		expect(pasted("not a url", { variant: "url" })).toEqual({ skip: true });
	});

	test("text cells turn copied lists and checkboxes into readable text", () => {
		expect(pasted('["a","b"]')).toEqual({ skip: false, value: "a, b" });
		expect(pasted(JSON.stringify([FILE]))).toEqual({
			skip: false,
			value: "a.pdf",
		});
		expect(pasted("true")).toEqual({ skip: false, value: "Checked" });
		expect(pasted("false")).toEqual({ skip: false, value: "Unchecked" });
		expect(pasted("free text")).toEqual({ skip: false, value: "free text" });
	});
});

describe("serializeCellValue", () => {
	test("lists and files are copied as JSON that a paste reads back", () => {
		const text = serializeCellValue(["draft", "live"], "multi-select");
		expect(pasted(text, MULTI)).toEqual({
			skip: false,
			value: ["draft", "live"],
		});
		expect(serializeCellValue([], "file")).toBe("[]");
		expect(serializeCellValue(null, "file")).toBe("");
	});

	test("other values are copied as text", () => {
		expect(serializeCellValue(null, "short-text")).toBe("");
		expect(serializeCellValue(true, "checkbox")).toBe("true");
		expect(serializeCellValue(new Date(0), undefined)).toBe(
			"1970-01-01T00:00:00.000Z"
		);
	});
});

// Only the parts of a TanStack column the clipboard reads
function columnsById(cells: Record<string, CellOpts | undefined>) {
	return new Map(
		Object.entries(cells).map(([id, cell]) => [
			id,
			{ columnDef: { meta: { cell } } },
		])
	) as unknown as Parameters<typeof getClearedCellUpdates>[1];
}

describe("getPasteUpdates", () => {
	const columnById = columnsById({
		name: undefined,
		count: { variant: "number" },
		status: SELECT,
	});
	const navigableColumnIds = ["name", "count", "status"];

	test("fills right and down from the start cell, inside the grid", () => {
		const result = getPasteUpdates(
			[
				["5", "live", "extra"],
				["x", "draft"],
				["7", "live"],
			],
			{
				columnById,
				navigableColumnIds,
				rowCount: 2,
				startColIndex: 1,
				startRowIndex: 0,
			}
		);
		expect(result.updates).toEqual([
			{ rowIndex: 0, columnId: "count", value: 5 },
			{ rowIndex: 0, columnId: "status", value: "live" },
			{ rowIndex: 1, columnId: "status", value: "draft" },
		]);
		expect(result.skipped).toBe(1);
		expect(result.endRowIndex).toBe(1);
		expect(result.endColIndex).toBe(2);
	});
});

describe("getClearedCellUpdates", () => {
	test("each cell gets the empty value of its variant", () => {
		const columnById = columnsById({
			name: undefined,
			count: { variant: "number" },
			tags: MULTI,
		});
		expect(
			getClearedCellUpdates(["0:name", "1:count", "2:tags"], columnById)
		).toEqual([
			{ rowIndex: 0, columnId: "name", value: "" },
			{ rowIndex: 1, columnId: "count", value: null },
			{ rowIndex: 2, columnId: "tags", value: [] },
		]);
	});
});

describe("formatCellCount", () => {
	test("uses the singular for one cell", () => {
		expect(formatCellCount(1)).toBe("1 cell");
		expect(formatCellCount(3)).toBe("3 cells");
	});
});
