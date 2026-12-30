import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";

const originalFetch = globalThis.fetch;
const platform = { OS: "ios" };
const getItemAsync = mock(async (_key: string) => "stored-session-data");
const deleteItemAsync = mock(async (_key: string) => undefined);

function mockFetch(
	implementation: (...args: Parameters<typeof fetch>) => Promise<Response>,
) {
	return Object.assign(mock(implementation), {
		preconnect: originalFetch.preconnect,
	});
}

mock.module("react-native", () => ({ Platform: platform }));
mock.module("@better-auth/expo/client", () => ({
	getCookie: (_stored: string) => "updatenight.session_token=session-1",
}));
mock.module("@updatenight/env/native", () => ({
	env: { EXPO_PUBLIC_SERVER_URL: "https://api.example.test" },
}));
mock.module("expo-secure-store", () => ({ getItemAsync, deleteItemAsync }));

const { entryKindFrom, getEntries, onSessionLost, searchEntries } =
	await import("./api.ts");

beforeEach(() => {
	platform.OS = "ios";
	getItemAsync.mockClear();
	deleteItemAsync.mockClear();
});

afterAll(() => {
	globalThis.fetch = originalFetch;
});

describe("native API client", () => {
	it("sends the saved session and exact filters with catalog requests", async () => {
		const fetchMock = mockFetch(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				new Response(
					JSON.stringify({ items: [], total: 0, page: 2, limit: 20, pages: 0 }),
					{ status: 200 },
				),
		);
		globalThis.fetch = fetchMock;

		await getEntries({ kind: "tool", q: "pixel art", page: 2, limit: 20 });

		expect(fetchMock).toHaveBeenCalledWith(
			"https://api.example.test/api/entries?kind=tool&q=pixel+art&page=2&limit=20",
			{
				// Native has no browser Origin, so the client names the API origin.
				headers: {
					"Content-Type": "application/json",
					Cookie: "updatenight.session_token=session-1",
					Origin: "https://api.example.test",
				},
				signal: expect.any(AbortSignal),
			},
		);
	});

	it("uses browser-managed cookies on web without calling SecureStore", async () => {
		platform.OS = "web";
		const fetchMock = mockFetch(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				new Response(
					JSON.stringify({ items: [], total: 0, page: 1, limit: 24, pages: 0 }),
					{ status: 200 },
				),
		);
		globalThis.fetch = fetchMock;

		await getEntries();

		expect(fetchMock).toHaveBeenCalledWith(
			"https://api.example.test/api/entries",
			{
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				signal: expect.any(AbortSignal),
			},
		);
		expect(getItemAsync).not.toHaveBeenCalled();
		expect(deleteItemAsync).not.toHaveBeenCalled();
	});

	it("clears stored session credentials after an API 401", async () => {
		globalThis.fetch = mockFetch(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				new Response("Unauthorized", { status: 401 }),
		);
		const lost = mock(() => undefined);
		onSessionLost(lost);

		await expect(getEntries()).rejects.toThrow("Something went wrong (401).");

		expect(deleteItemAsync).toHaveBeenCalledWith("updatenight_cookie");
		expect(deleteItemAsync).toHaveBeenCalledWith("updatenight_session_data");
		expect(lost).toHaveBeenCalledTimes(1);
	});

	it("reads every kind of entry the search answers", () => {
		expect(entryKindFrom("component")).toBe("component");
		expect(entryKindFrom("component-library")).toBe("component-library");
		expect(entryKindFrom("mcp")).toBe("mcp");
		expect(entryKindFrom("something else")).toBe("tool");
		expect(entryKindFrom(undefined)).toBe("tool");
	});

	it("sends semantic search as JSON and returns the API contract", async () => {
		const searchResponse = {
			items: [],
			total: 0,
			query: "pixel art",
			blurred: true,
		};
		const fetchMock = mockFetch(
			async (_input: RequestInfo | URL, _init?: RequestInit) =>
				new Response(JSON.stringify(searchResponse), { status: 200 }),
		);
		globalThis.fetch = fetchMock;

		expect(
			await searchEntries({ q: "pixel art", kind: "tool", limit: 10 }),
		).toEqual(searchResponse);
		expect(fetchMock).toHaveBeenCalledWith(
			"https://api.example.test/api/search",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ q: "pixel art", kind: "tool", limit: 10 }),
			}),
		);
	});
});
