const TABLE = /<table[\s>]/i;
/** Parts the editor already sets on lines of their own. */
const BLOCKS = /<(?:p|li|h[1-6]|blockquote)[\s>]/i;
const LINE_BREAK = /\r\n|\r|\n/;
const TABS = /\t+/g;
/** Nodes of an editor of ours, and mentions, are pasted as they are. */
const OWN_NODES = ["data-slate-fragment", "data-mention"];

/**
 * Cells copied from a spreadsheet as plain lines: a line for each row, with a
 * space between the cells. The editor knows no tables, so it would run the
 * words of all cells together. Null when the paste is not made of cells.
 */
export function pastedCells(
	data: Pick<DataTransfer, "getData">
): string | null {
	const html = data.getData("text/html");
	if (!TABLE.test(html) || OWN_NODES.some((mark) => html.includes(mark))) {
		return null;
	}
	const text = data.getData("text/plain");
	if (!text.includes("\t") && BLOCKS.test(html)) {
		return null;
	}
	const rows = text
		.split(LINE_BREAK)
		.map((row) => row.replace(TABS, " ").trim())
		.join("\n")
		.trim();
	return rows || null;
}

/** Words as a paste that holds nothing else, for the editor to take. */
export function wordsOnly(text: string): DataTransfer {
	return {
		files: [],
		getData: (type: string) => (type === "text/plain" ? text : ""),
		types: ["text/plain"],
	} as unknown as DataTransfer;
}
