import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import type { SavedEntry } from "./types";

const originalFetch = globalThis.fetch;
const getToken = mock(async () => "extension-token");
mock.module("./storage", () => ({ getToken }));

const { saveEntry, searchEntries } = await import("./api.ts");

beforeEach(() => {
	getToken.mockClear();
});

afterAll(() => {
	globalThis.fetch = originalFetch;
});

describe("extension API workflows", () => {
	it("searches through the semantic API and consumes the CLI-compatible entry IDs", async () => {
		const entry = {
			_id: "entry-1",
			kind: "tool",
			slug: "pixel-editor",
			name: "Pixel Editor",
			tagline: "A tool for pixel art",
			categories: ["Design"],
			pricing: "free",
			ogImage: null,
			homepageUrl: "https://pixels.example",
		};
		const responseBody = { items: [entry], total: 1, blurred: false };
		const fetchMock = Object.assign(mock(
			async (_input: RequestInfo | URL, _options?: RequestInit) =>
				new Response(JSON.stringify(responseBody), { status: 200 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		const response = await searchEntries("pixel art", "tool");

		expect(response.items[0]?._id).toBe("entry-1");
		expect(response.items[0]?.homepageUrl).toBe("https://pixels.example");
		expect(fetchMock).toHaveBeenCalledWith(
			"https://server.updatenight.com/api/search",
			expect.objectContaining({
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: "Bearer extension-token",
				},
				body: JSON.stringify({ q: "pixel art", kind: "tool", limit: 20 }),
			})
		);
	});

	it("saves the selected catalog entry by its actual entry ID", async () => {
		const save = {
			_id: "save-1",
			entryId: {
				_id: "entry-1",
				kind: "tool",
				slug: "pixel-editor",
				name: "Pixel Editor",
				tagline: "A tool for pixel art",
				categories: ["Design"],
				pricing: "free",
				ogImage: null,
				homepageUrl: "https://pixels.example",
			},
			tags: [],
			note: "",
			createdAt: "2026-09-26T00:00:00.000Z",
		} satisfies SavedEntry;
		const fetchMock = Object.assign(mock(
			async (_input: RequestInfo | URL, _options?: RequestInit) =>
				new Response(JSON.stringify(save), { status: 201 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		expect(await saveEntry("entry-1")).toEqual(save);
		expect(fetchMock).toHaveBeenCalledWith(
			"https://server.updatenight.com/api/library/saves",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ entryId: "entry-1", tags: [] }),
			})
		);
	});
});
