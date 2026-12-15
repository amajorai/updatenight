import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeServerFetch } from "../testing/fake-server-fetch";
import { ApiError } from "./api-error";

const api = fakeServerFetch();
mock.module("@/src/lib/server-api", () => ({ serverFetch: api.serverFetch }));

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
	api.reset();
});

describe("entry detail loader", () => {
	it("reads the entry of the kind and slug and fills the defaults", async () => {
		api.respond = () => RAW;

		const entry = await fetchEntryDetail("tool", "webwright");

		expect(api.serverFetch).toHaveBeenCalledTimes(1);
		expect(api.calls[0]?.path).toBe("/api/entries/tool/webwright");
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
		api.respond = () => ({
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
		expect(api.serverFetch).toHaveBeenCalledTimes(1);
	});

	it("looks the brand up by id when the API only sends the id", async () => {
		api.respond = (path) =>
			path.startsWith("/api/brands/")
				? { _id: "b2", name: "Beta", slug: "beta", extra: "dropped" }
				: { ...RAW, brandId: "b2" };

		const entry = await fetchEntryDetail("mcp", "webwright");

		expect(api.paths()).toEqual([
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
		api.respond = (path) =>
			path.startsWith("/api/brands/")
				? new ApiError(500, path)
				: { ...RAW, brandId: "b2" };

		const entry = await fetchEntryDetail("skill", "webwright");

		expect(entry?.brand).toBeNull();
		expect(entry?.name).toBe("Webwright");
	});

	it("returns null only for a 404, so the page shows not found", async () => {
		api.respond = (path) => new ApiError(404, path);

		expect(await fetchEntryDetail("tool", "gone")).toBeNull();
	});

	it("lets every other failure reach the error state of the route", async () => {
		api.respond = (path) => new ApiError(503, path);
		await expect(fetchEntryDetail("tool", "webwright")).rejects.toThrow(
			"API error 503"
		);

		api.respond = () => new TypeError("fetch failed");
		await expect(fetchEntryDetail("tool", "webwright")).rejects.toThrow(
			"fetch failed"
		);
	});

	it("keeps a slug and a brand id inside their own path segment", async () => {
		api.respond = (path) =>
			path.startsWith("/api/brands/")
				? new ApiError(404, path)
				: { ...RAW, slug: "../../admin/users?x=1", brandId: "../users" };

		await fetchEntryDetail("tool", "../../admin/users?x=1");

		expect(api.paths()).toEqual([
			"/api/entries/tool/..%2F..%2Fadmin%2Fusers%3Fx%3D1",
			"/api/brands/by-id/..%2Fusers",
		]);
	});
});
