import { beforeEach, describe, expect, it, mock } from "bun:test";
import { ApiError } from "./api-error";

type Answer = (path: string) => unknown;

let answer: Answer = () => ({});
const serverFetch = mock((path: string): Promise<unknown> => {
	const value = answer(path);
	return value instanceof Error
		? Promise.reject(value)
		: Promise.resolve(value);
});
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const { fetchEntryDetail } = await import("./fetch-entry-detail.ts");

const RAW = {
	_id: "e1",
	kind: "tool",
	slug: "webwright",
	name: "Webwright",
	tagline: "Browser agent",
	homepageUrl: "https://webwright.example",
	pricing: "free",
	featured: false,
	sponsored: true,
};

beforeEach(() => {
	serverFetch.mockClear();
	answer = () => ({});
});

describe("entry detail loader", () => {
	it("reads the entry of the kind and slug and fills the defaults", async () => {
		answer = () => RAW;

		const entry = await fetchEntryDetail("tool", "webwright");

		expect(serverFetch).toHaveBeenCalledTimes(1);
		expect(serverFetch.mock.calls[0]?.[0]).toBe("/api/entries/tool/webwright");
		expect(entry).toMatchObject({
			_id: "e1",
			kind: "tool",
			slug: "webwright",
			sponsored: true,
			categories: [],
			ogImage: null,
			body: null,
			brand: null,
		});
	});

	it("keeps only the public fields of an embedded brand, without a second request", async () => {
		answer = () => ({
			...RAW,
			brand: {
				_id: "b1",
				name: "Acme",
				slug: "acme",
				logo: "/acme.png",
				ownerEmail: "owner@acme.example",
			},
			brandId: "b1",
		});

		const entry = await fetchEntryDetail("tool", "webwright");

		expect(entry?.brand).toEqual({
			_id: "b1",
			name: "Acme",
			slug: "acme",
			logo: "/acme.png",
		});
		expect(serverFetch).toHaveBeenCalledTimes(1);
	});

	it("looks the brand up by id when the API only sends the id", async () => {
		answer = (path) =>
			path.startsWith("/api/brands/")
				? { _id: "b2", name: "Beta", slug: "beta", extra: "dropped" }
				: { ...RAW, brandId: "b2" };

		const entry = await fetchEntryDetail("mcp", "webwright");

		expect(serverFetch.mock.calls.map((call) => call[0])).toEqual([
			"/api/entries/mcp/webwright",
			"/api/brands/by-id/b2",
		]);
		expect(entry?.brand).toEqual({
			_id: "b2",
			name: "Beta",
			slug: "beta",
			logo: undefined,
		});
	});

	it("shows the entry without a brand when the brand lookup fails", async () => {
		answer = (path) =>
			path.startsWith("/api/brands/")
				? new ApiError(500, path)
				: { ...RAW, brandId: "b2" };

		const entry = await fetchEntryDetail("skill", "webwright");

		expect(entry?.brand).toBeNull();
		expect(entry?.name).toBe("Webwright");
	});

	it("returns null only for a 404, so the page shows not found", async () => {
		answer = (path) => new ApiError(404, path);

		expect(await fetchEntryDetail("tool", "gone")).toBeNull();
	});

	it("lets every other failure reach the error state of the route", async () => {
		answer = (path) => new ApiError(503, path);
		await expect(fetchEntryDetail("tool", "webwright")).rejects.toThrow(
			"API error 503"
		);

		answer = () => new TypeError("fetch failed");
		await expect(fetchEntryDetail("tool", "webwright")).rejects.toThrow(
			"fetch failed"
		);
	});

	it("keeps a slug and a brand id inside their own path segment", async () => {
		answer = (path) =>
			path.startsWith("/api/brands/")
				? new ApiError(404, path)
				: { ...RAW, brandId: "../users" };

		await fetchEntryDetail("tool", "../../admin/users?x=1");

		expect(serverFetch.mock.calls.map((call) => call[0])).toEqual([
			"/api/entries/tool/..%2F..%2Fadmin%2Fusers%3Fx%3D1",
			"/api/brands/by-id/..%2Fusers",
		]);
	});
});
