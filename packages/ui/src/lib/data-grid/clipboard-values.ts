import {
	DOMAIN_REGEX,
	ISO_DATE_REGEX,
	TRUTHY_BOOLEANS,
	VALID_BOOLEANS,
} from "@updatenight/ui/lib/data-grid/constants";
import type { CellOpts } from "@updatenight/ui/lib/data-grid/types";
import {
	formatDateToString,
	getEmptyCellValue,
	getIsFileCellData,
	matchSelectOption,
	parseLocalDate,
} from "@updatenight/ui/lib/data-grid/values";

/** One pasted value as the cell stores it, or `skip` when it does not fit the cell. */
export type PastedCellValue = { skip: false; value: unknown } | { skip: true };

type CellVariant = CellOpts["variant"];
type PasteParser = (
	text: string,
	cellOpts: CellOpts | undefined
) => PastedCellValue;

const SKIP: PastedCellValue = { skip: true };

function accept(value: unknown): PastedCellValue {
	return { skip: false, value };
}

function getOptions(cellOpts: CellOpts | undefined) {
	return cellOpts?.variant === "select" || cellOpts?.variant === "multi-select"
		? cellOpts.options
		: [];
}

/** The parsed JSON, or undefined when the text is not JSON. */
function tryParseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function isAbsoluteUrl(text: string): boolean {
	try {
		new URL(text);
		return true;
	} catch {
		return false;
	}
}

/** A list copied from a multi-select cell (JSON array) or typed as "a, b". */
function parseList(text: string): string[] {
	const parsed = tryParseJson(text);
	if (Array.isArray(parsed)) {
		return parsed.filter((item): item is string => typeof item === "string");
	}
	return text.split(",").map((item) => item.trim());
}

/** Text cells: a copied date, list, file list or checkbox turns into readable text. */
function parseText(text: string): PastedCellValue {
	if (ISO_DATE_REGEX.test(text)) {
		const date = new Date(text);
		if (!Number.isNaN(date.getTime())) {
			return accept(date.toLocaleDateString());
		}
	}

	const firstChar = text[0];
	if (firstChar === "[") {
		const parsed = tryParseJson(text);
		if (Array.isArray(parsed)) {
			if (parsed.length > 0 && parsed.every(getIsFileCellData)) {
				return accept(parsed.map((file) => file.name).join(", "));
			}
			if (parsed.every((item) => typeof item === "string")) {
				return accept(parsed.join(", "));
			}
		}
	} else if (firstChar === "t" || firstChar === "f") {
		const lower = text.trim().toLowerCase();
		if (lower === "true" || lower === "false") {
			return accept(lower === "true" ? "Checked" : "Unchecked");
		}
	}

	return accept(text);
}

const PASTE_PARSERS: Partial<Record<CellVariant, PasteParser>> = {
	number: (text) => {
		const num = Number.parseFloat(text);
		return Number.isNaN(num) ? SKIP : accept(num);
	},
	checkbox: (text) => {
		const lower = text.toLowerCase();
		return VALID_BOOLEANS.has(lower)
			? accept(TRUTHY_BOOLEANS.has(lower))
			: SKIP;
	},
	// Stored as "YYYY-MM-DD" in local time, like the date cell's editor saves it
	date: (text) => {
		const date = parseLocalDate(text) ?? new Date(text);
		return Number.isNaN(date.getTime())
			? SKIP
			: accept(formatDateToString(date));
	},
	select: (text, cellOpts) => {
		const matched = matchSelectOption(text, getOptions(cellOpts));
		return matched ? accept(matched) : SKIP;
	},
	"multi-select": (text, cellOpts) => {
		const options = getOptions(cellOpts);
		const values = parseList(text);
		const validated = values
			.map((value) => matchSelectOption(value, options))
			.filter((value): value is string => Boolean(value));
		return values.length > 0 && validated.length === 0
			? SKIP
			: accept(validated);
	},
	file: (text) => {
		const parsed = tryParseJson(text);
		if (!Array.isArray(parsed)) {
			return SKIP;
		}
		const validFiles = parsed.filter(getIsFileCellData);
		return parsed.length > 0 && validFiles.length === 0
			? SKIP
			: accept(validFiles);
	},
	url: (text) => {
		const firstChar = text[0];
		if (firstChar === "[" || firstChar === "{") {
			return SKIP;
		}
		return isAbsoluteUrl(text) || DOMAIN_REGEX.test(text) ? accept(text) : SKIP;
	},
};

/**
 * Turns one pasted text field into the value the cell stores. An empty field
 * clears the cell; a field the cell cannot hold (a word in a number cell, an
 * unknown option) is skipped.
 */
export function parsePastedValue(
	text: string,
	cellOpts: CellOpts | undefined
): PastedCellValue {
	const variant = cellOpts?.variant;
	if (!text) {
		return accept(getEmptyCellValue(variant));
	}
	const parse = (variant && PASTE_PARSERS[variant]) ?? parseText;
	return parse(text, cellOpts);
}

/** One cell value as copied text; lists and files as JSON so a paste can read them back. */
export function serializeCellValue(
	value: unknown,
	variant: CellVariant | undefined
): string {
	if (variant === "file" || variant === "multi-select") {
		return value ? JSON.stringify(value) : "";
	}
	if (value instanceof Date) {
		return value.toISOString();
	}
	return String(value ?? "");
}
