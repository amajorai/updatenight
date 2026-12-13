/**
 * A small RFC 4180 CSV reader for GTM's candidate files: quoted fields,
 * doubled quotes, commas and line breaks inside quotes, CRLF or LF, and a
 * leading byte-order mark. The first row names the columns.
 */

const BOM = "﻿";
export const MAX_IMPORT_ROWS = 100;

function parseRows(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let quoted = false;
	let index = text.startsWith(BOM) ? 1 : 0;
	const endField = () => {
		row.push(field);
		field = "";
	};
	const endRow = () => {
		endField();
		if (row.some((value) => value.trim() !== "")) {
			rows.push(row);
		}
		row = [];
	};
	while (index < text.length) {
		const char = text[index] ?? "";
		const next = text[index + 1];
		index += 1;
		if (quoted) {
			if (char === '"' && next === '"') {
				field += '"';
				index += 1;
			} else if (char === '"') {
				quoted = false;
			} else {
				field += char;
			}
			continue;
		}
		if (char === '"' && field === "") {
			quoted = true;
		} else if (char === ",") {
			endField();
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && next === "\n") {
				index += 1;
			}
			endRow();
		} else {
			field += char;
		}
	}
	if (quoted) {
		throw new Error("CSV has an unclosed quote");
	}
	if (field !== "" || row.length > 0) {
		endRow();
	}
	return rows;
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
