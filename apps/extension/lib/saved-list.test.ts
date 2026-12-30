import { describe, expect, it } from "bun:test";
import { mergeSaves } from "./saved-list";
import type { LibraryItem } from "./self-library";

const page = (id: string, day: number, extra: Partial<LibraryItem> = {}): LibraryItem => ({
	_id: id,
	url: `https://example.com/${id}`,
	canonicalUrl: null,
	title: `Page ${id}`,
	description: "",
	cover: null,
	favicon: null,
	siteName: "Example",
	type: "article",
	tags: [],
	note: "",
	folderId: null,
	folder: null,
	entryId: null,
	entry: null,
	selection: null,
	imageUrl: null,
	private: true,
	source: "popup",
	createdAt: `2026-01-0${day}T00:00:00.000Z`,
	updatedAt: `2026-01-0${day}T00:00:00.000Z`,
	...extra,
});

const bookmark = (id: string, day: number, name: string) => ({
	_id: `save-${id}`,
	createdAt: `2026-01-0${day}T00:00:00.000Z`,
	entryId: { _id: id, kind: "mcp", slug: id, name, tagline: "Reads your books" },
});

describe("the list of saves", () => {
	it("holds saved pages and saved tools, newest first", () => {
		const rows = mergeSaves([page("b", 3), page("a", 1)], [bookmark("ledger", 2, "Ledger")], "", 20);
		expect(rows.map((row) => row.title)).toEqual(["Page b", "Ledger", "Page a"]);
		expect(rows[1].href).toBe("https://updatenight.com/mcp/ledger");
		expect(rows[1].meta).toBe("MCP server · Reads your books");
	});

	it("shows a tool once when its site is saved too", () => {
		const rows = mergeSaves([page("a", 1, { entryId: "ledger" })], [bookmark("ledger", 2, "Ledger")], "", 20);
		expect(rows.map((row) => row.id)).toEqual(["a"]);
	});

	it("searches the saved tools, and keeps to the limit", () => {
		const tools = [bookmark("ledger", 2, "Ledger"), bookmark("inkpad", 4, "Inkpad")];
		expect(mergeSaves([], tools, " LEDGER ", 20).map((row) => row.title)).toEqual(["Ledger"]);
		expect(mergeSaves([page("a", 1)], tools, "", 2).map((row) => row.title)).toEqual(["Inkpad", "Ledger"]);
	});

	it("leaves out a tool that is gone", () => {
		expect(mergeSaves([], [{ _id: "s", createdAt: "2026-01-01", entryId: null }], "", 20)).toEqual([]);
	});
});
