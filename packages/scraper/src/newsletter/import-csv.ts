/**
 * Reads a subscriber list an admin uploads: a Substack subscriber export,
 * a CSV with an email column, or plain addresses one per line.
 */

/** The largest file an import takes, in bytes of UTF-8. */
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
/** The most rows one import takes; a larger list is split by the admin. */
export const MAX_IMPORT_ROWS = 50_000;

/** A file that cannot be imported, with a message an admin can act on. */
export class SubscriberImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SubscriberImportError";
	}
}

/** One reader of an uploaded list, before the address is checked. */
export interface SubscriberCsvRow {
	/** When the reader joined the old list, when the file says. */
	createdAt?: Date;
	/** The old list had stopped sending to this reader. */
	disabled: boolean;
	email: string;
}

/** The byte order mark some spreadsheet programs put before the text. */
const BOM = String.fromCharCode(0xfe_ff);

/**
 * The text of a quoted field that opens at `start` (just after its quote),
 * and the index just after its closing quote. A doubled quote is a quote.
 */
function readQuoted(
	source: string,
	start: number
): { end: number; text: string } {
	let text = "";
	let index = start;
	while (index < source.length) {
		const close = source.indexOf('"', index);
		if (close < 0) {
			break;
		}
		text += source.slice(index, close);
		if (source[close + 1] !== '"') {
			return { end: close + 1, text };
		}
		text += '"';
		index = close + 2;
	}
	throw new SubscriberImportError(
		"The file ends inside a quoted field: a closing quote is missing"
	);
}

/**
 * RFC 4180 CSV: fields split by commas, records by CRLF, LF or CR; a quoted
 * field may hold commas, line breaks and doubled quotes. A quote inside an
 * unquoted field is kept as text, the way spreadsheets read it. Blank lines
 * are dropped.
 */
export function parseCsv(text: string): string[][] {
	const source = text.startsWith(BOM) ? text.slice(1) : text;
	const records: string[][] = [];
	let record: string[] = [];
	let field = "";

	const endRecord = () => {
		record.push(field);
		field = "";
		const blank = record.length === 1 && record[0]?.trim() === "";
		if (!blank) {
			records.push(record);
		}
		record = [];
	};

	let index = 0;
	while (index < source.length) {
		const char = source[index];
		if (char === '"' && field === "") {
			const quoted = readQuoted(source, index + 1);
			// Text after the closing quote belongs to the same field.
			field = quoted.text;
			index = quoted.end;
			continue;
		}
		if (char === ",") {
			record.push(field);
			field = "";
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && source[index + 1] === "\n") {
				index++;
			}
			endRecord();
		} else {
			field += char;
		}
		index++;
	}
	if (field !== "" || record.length > 0) {
		endRecord();
	}
	return records;
}

/** Header names an address column goes by, compared in lower case. */
const EMAIL_HEADERS = new Set([
	"email",
	"e-mail",
	"email address",
	"email_address",
	"emailaddress",
]);
const CREATED_HEADERS = ["created_at", "created", "subscribed_at", "date"];
const DISABLED_HEADERS = ["email_disabled"];
const TRUE_VALUES = new Set(["true", "yes", "1", "y"]);

function headerIndex(
	header: readonly string[],
	names: readonly string[]
): number {
	for (const name of names) {
		const found = header.indexOf(name);
		if (found >= 0) {
			return found;
		}
	}
	return -1;
}

function dateOf(value: string | undefined): Date | undefined {
	const text = value?.trim();
	if (!text) {
		return;
	}
	const time = Date.parse(text);
	return Number.isNaN(time) ? undefined : new Date(time);
}

function byteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

/**
 * The readers of an uploaded list. With a header row, the address comes
 * from its email column (Substack calls it "email"), the join date from
 * created_at and the left-the-list flag from email_disabled. Without one,
 * the first cell of each line is the address. Throws SubscriberImportError
 * for a file that is too large, has too many rows, or has no address
 * column.
 */
export function parseSubscriberCsv(text: string): SubscriberCsvRow[] {
	if (byteLength(text) > MAX_IMPORT_BYTES) {
		throw new SubscriberImportError(
			"The file is larger than 8 MB: split it and import the parts"
		);
	}
	const records = parseCsv(text);
	const first = records[0];
	if (!first) {
		return [];
	}
	const header = first.map((cell) => cell.trim().toLowerCase());
	const emailColumn = header.findIndex((name) => EMAIL_HEADERS.has(name));
	const hasHeader = emailColumn >= 0;
	if (!(hasHeader || first[0]?.includes("@"))) {
		throw new SubscriberImportError(
			'The file has no "email" column and its first line is not an address'
		);
	}
	const body = hasHeader ? records.slice(1) : records;
	if (body.length > MAX_IMPORT_ROWS) {
		throw new SubscriberImportError(
			`The file has ${body.length} rows; one import takes at most ${MAX_IMPORT_ROWS}`
		);
	}
	const addressAt = hasHeader ? emailColumn : 0;
	const createdAt = hasHeader ? headerIndex(header, CREATED_HEADERS) : -1;
	const disabledAt = hasHeader ? headerIndex(header, DISABLED_HEADERS) : -1;
	return body.map((cells) => {
		const row: SubscriberCsvRow = {
			email: cells[addressAt] ?? "",
			disabled:
				disabledAt >= 0 &&
				TRUE_VALUES.has((cells[disabledAt] ?? "").trim().toLowerCase()),
		};
		const joined = createdAt >= 0 ? dateOf(cells[createdAt]) : undefined;
		if (joined) {
			row.createdAt = joined;
		}
		return row;
	});
}
