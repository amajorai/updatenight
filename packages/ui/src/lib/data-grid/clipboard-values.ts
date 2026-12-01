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

/** The parsed JSON when the text is a JSON array, otherwise null. */
function parseJsonArray(text: string): unknown[] | null {
	try {
		const parsed: unknown = JSON.parse(text);
		return Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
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
	const parsed = parseJsonArray(text);
	if (parsed) {
		return parsed.filter((item): item is string => typeof item === "string");
	}
	return text.split(",").map((item) => item.trim());
}

/** A copied ISO date as a local date string, or null. */
function isoDateToText(text: string): string | null {
	if (!ISO_DATE_REGEX.test(text)) {
		return null;
	}
	const date = new Date(text);
	return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString();
}

/** A copied file list (names) or option list as "a, b", or null. */
function jsonListToText(text: string): string | null {
	const parsed = parseJsonArray(text);
	if (!parsed) {
		return null;
	}
	if (parsed.length > 0 && parsed.every(getIsFileCellData)) {
		return parsed.map((file) => file.name).join(", ");
	}
	if (parsed.every((item) => typeof item === "string")) {
		return parsed.join(", ");
	}
	return null;
}

/** A copied checkbox value ("true" or "false") as "Checked" or "Unchecked", or null. */
function booleanToText(text: string): string | null {
	const lower = text.trim().toLowerCase();
	if (lower === "true" || lower === "false") {
		return lower === "true" ? "Checked" : "Unchecked";
	}
	return null;
}

/** Text cells: a copied date, list, file list or checkbox turns into readable text. */
function parseText(text: string): PastedCellValue {
	const firstChar = text[0];
	let readable: string | null;
	if (firstChar === "[") {
		readable = jsonListToText(text);
	} else if (firstChar === "t" || firstChar === "f") {
		readable = booleanToText(text);
	} else {
		readable = isoDateToText(text);
	}
	return accept(readable ?? text);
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
		const parsed = parseJsonArray(text);
		if (!parsed) {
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
