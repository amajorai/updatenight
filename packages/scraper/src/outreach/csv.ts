/**
 * A small RFC 4180 CSV reader for GTM's candidate files: quoted fields,
 * doubled quotes, commas and line breaks inside quotes, CRLF or LF, and a
 * leading byte-order mark. The first row names the columns.
 */

const BOM = "﻿";
export const MAX_IMPORT_ROWS = 100;

interface CsvCursor {
	field: string;
	index: number;
	quoted: boolean;
	row: string[];
	rows: string[][];
}

function endField(cursor: CsvCursor): void {
	cursor.row.push(cursor.field);
	cursor.field = "";
}

function endRow(cursor: CsvCursor): void {
	endField(cursor);
	if (cursor.row.some((value) => value.trim() !== "")) {
		cursor.rows.push(cursor.row);
	}
	cursor.row = [];
}

/** One character inside quotes: a doubled quote is a quote, one closes. */
function readQuoted(cursor: CsvCursor, char: string, next: string | undefined) {
	if (char === '"' && next === '"') {
		cursor.field += '"';
		cursor.index += 1;
	} else if (char === '"') {
		cursor.quoted = false;
	} else {
		cursor.field += char;
	}
}

/** One character outside quotes. */
function readPlain(cursor: CsvCursor, char: string, next: string | undefined) {
	if (char === '"' && cursor.field === "") {
		cursor.quoted = true;
	} else if (char === ",") {
		endField(cursor);
	} else if (char === "\n" || char === "\r") {
		if (char === "\r" && next === "\n") {
			cursor.index += 1;
		}
		endRow(cursor);
	} else {
		cursor.field += char;
	}
}

function parseRows(text: string): string[][] {
	const cursor: CsvCursor = {
		field: "",
		index: text.startsWith(BOM) ? 1 : 0,
		quoted: false,
		row: [],
		rows: [],
	};
	while (cursor.index < text.length) {
		const char = text[cursor.index] ?? "";
		const next = text[cursor.index + 1];
		cursor.index += 1;
		if (cursor.quoted) {
			readQuoted(cursor, char, next);
		} else {
			readPlain(cursor, char, next);
		}
	}
	if (cursor.quoted) {
		throw new Error("CSV has an unclosed quote");
	}
	if (cursor.field !== "" || cursor.row.length > 0) {
		endRow(cursor);
	}
	return cursor.rows;
}

/** Rows as objects keyed by the header row's trimmed, lower-case names. */
export function parseCsv(text: string): Record<string, string>[] {
	const [header, ...rows] = parseRows(text);
	if (!header) {
		return [];
	}
	if (rows.length > MAX_IMPORT_ROWS) {
		throw new Error(`CSV has more than ${MAX_IMPORT_ROWS} rows`);
	}
	const names = header.map((name) => name.trim().toLowerCase());
	return rows.map((cells) => {
		const record: Record<string, string> = {};
		for (const [position, name] of names.entries()) {
			if (name) {
				record[name] = (cells[position] ?? "").trim();
			}
		}
		return record;
	});
}
