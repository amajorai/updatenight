import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import type { SavedEntry } from "./types";

const originalFetch = globalThis.fetch;
const getToken = mock(async () => "extension-token");
mock.module("./storage", () => ({ getToken }));

const { ApiError, endsSignIn, getNews, getSavedEntryIds, saveEntry, searchEntries, searchNews } = await import("./api.ts");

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
			"https://api.updatenight.com/api/search",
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

	it("asks for the feed without the sign-in, and searches the news with it", async () => {
		const fetchMock = Object.assign(mock(
			async (_input: RequestInfo | URL, _options?: RequestInit) =>
				new Response(JSON.stringify({ items: [] }), { status: 200 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		await getNews(7, { anonymous: true });
		expect(getToken).not.toHaveBeenCalled();
		expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ "Content-Type": "application/json" });

		await searchNews("voice & video", 6);
		expect(fetchMock.mock.calls[1]?.[0]).toBe("https://api.updatenight.com/api/news?q=voice+%26+video&limit=6");
		expect(fetchMock.mock.calls[1]?.[1]?.headers).toHaveProperty("Authorization");
	});

	it("ends the sign-in only when the server refuses it", async () => {
		globalThis.fetch = Object.assign(mock(
			async () => new Response(JSON.stringify({ error: "Busy" }), { status: 503 })
		), { preconnect: () => undefined });
		const failure = await getNews().catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(ApiError);
		expect(failure).toHaveProperty("message", "Busy");
		expect(endsSignIn(failure)).toBe(false);
		expect(endsSignIn(new ApiError(429, "Slow down"))).toBe(false);
		expect(endsSignIn(new TypeError("Failed to fetch"))).toBe(false);
		expect(endsSignIn(new ApiError(401, "Unauthorized"))).toBe(true);
	});

	it("asks which of the found entries are saved already", async () => {
		const fetchMock = Object.assign(mock(
			async (_input: RequestInfo | URL, _options?: RequestInit) =>
				new Response(JSON.stringify({ saves: [{ entryId: "entry-2", saveId: "s-1", collectionIds: [] }] }), { status: 200 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		expect(await getSavedEntryIds([])).toEqual([]);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(await getSavedEntryIds(["entry-1", "entry-2"])).toEqual(["entry-2"]);
		expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
			"https://api.updatenight.com/api/library/saves/check?entryIds=entry-1%2Centry-2"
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
			"https://api.updatenight.com/api/library/saves",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ entryId: "entry-1", tags: [] }),
				// The popup can close while the bookmark is on its way.
				keepalive: true,
			})
		);
	});
});
