import { describe, expect, test } from "bun:test";
import { pastedCells, wordsOnly } from "./paste-cells";

function clipboard(text: string, html = "") {
	return {
		getData: (type: string) =>
			({ "text/html": html, "text/plain": text })[type] ?? "",
	};
}

const table = (cells: string) =>
	`<html><body><table border=0>${cells}</table></body></html>`;

describe("pasted cells", () => {
	test("keep a line for each row and a space between the cells", () => {
		const html = table(
			"<tr><td>Item</td><td>Qty</td></tr><tr><td>Apples</td><td>3</td></tr>"
		);
		expect(pastedCells(clipboard("Item\tQty\r\nApples\t3\r\n", html))).toBe(
			"Item Qty\nApples 3"
		);
	});

	test("of one column stay on lines of their own", () => {
		const html = table("<tr><td>Apples</td></tr><tr><td>Pears</td></tr>");
		expect(pastedCells(clipboard("Apples\r\nPears\r\n", html))).toBe(
			"Apples\nPears"
		);
	});

	test("an empty first cell does not indent the line", () => {
		const html = table("<tr><td></td><td>Qty</td></tr>");
		expect(pastedCells(clipboard("\tQty", html))).toBe("Qty");
	});

	test("other pastes are left to the editor", () => {
		expect(pastedCells(clipboard("a\tb"))).toBeNull();
		expect(pastedCells(clipboard("Hi", "<p><b>Hi</b></p>"))).toBeNull();
		// A page laid out with a table keeps its styling.
		const page = table("<tr><td><p>One</p><p><b>Two</b></p></td></tr>");
		expect(pastedCells(clipboard("One\n\nTwo", page))).toBeNull();
		const own = table('<tr><td data-slate-fragment="x">a</td></tr>');
		expect(pastedCells(clipboard("a\tb", own))).toBeNull();
	});

	test("reach the editor as plain words only", () => {
		const data = wordsOnly("Item Qty");
		expect(data.getData("text/plain")).toBe("Item Qty");
		expect(data.getData("text/html")).toBe("");
	});
});
