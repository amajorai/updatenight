import { beforeEach, describe, expect, mock, test } from "bun:test";
import { fakeServerFetch } from "../testing/fake-server-fetch";
import { ApiError } from "./api-error";

const api = fakeServerFetch();
mock.module("@/src/lib/server-api", () => ({ serverFetch: api.serverFetch }));

const {
	fetchComponentLibraries,
	fetchComponentLibrary,
	fetchComponentPage,
	fetchComponentsForLibrary,
	mapComponentRecord,
} = await import("./component-library-data");

beforeEach(() => {
	api.reset();
});

describe("component library loaders", () => {
	test("the library list passes API failures on, so the page shows its error state", async () => {
		api.respond = () => ({ items: [{ slug: "shadcn-ui" }] });
		expect(await fetchComponentLibraries()).toEqual([
			{ slug: "shadcn-ui" },
		] as never);

		api.respond = (path) => new ApiError(503, path);
		await expect(fetchComponentLibraries()).rejects.toThrow("API error 503");
	});

	test("one library: encoded slug, null only for a 404", async () => {
		api.respond = () => ({ slug: "a b" });
		expect(await fetchComponentLibrary("a b")).toEqual({
			slug: "a b",
		} as never);
		expect(api.paths()).toEqual(["/api/entries/component-library/a%20b"]);

		api.respond = (path) => new ApiError(404, path);
		expect(await fetchComponentLibrary("gone")).toBeNull();

		api.respond = (path) => new ApiError(500, path);
		await expect(fetchComponentLibrary("x")).rejects.toThrow("API error 500");
	});

	test("components of a library are read from every page, in page order", async () => {
		api.respond = (path) => {
			const page = new URL(path, "https://api.test").searchParams.get("page");
			return { items: [{ slug: `item-${page ?? "1"}` }], pages: 3 };
		};

		const items = await fetchComponentsForLibrary("ui/x");

		expect(items.map((item) => item.slug)).toEqual([
			"item-1",
			"item-2",
			"item-3",
		]);
		expect(api.paths()).toEqual([
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full",
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full&page=2",
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full&page=3",
		]);
	});

	test("a single page or an empty answer asks only once", async () => {
		api.respond = () => ({ items: [], pages: 0 });
		expect(await fetchComponentsForLibrary("ui")).toEqual([]);
		expect(api.paths()).toHaveLength(1);
	});

	test("a component page carries the library it was opened from", async () => {
		api.respond = () => ({ slug: "button", componentLibrarySlug: "other" });

		expect(await fetchComponentPage("shadcn-ui", "button")).toEqual({
			slug: "button",
			componentLibrarySlug: "shadcn-ui",
		} as never);
		expect(api.paths()).toEqual(["/api/entries/component/shadcn-ui/button"]);

		api.respond = (path) => new ApiError(404, path);
		expect(await fetchComponentPage("shadcn-ui", "gone")).toBeNull();

		api.respond = (path) => new ApiError(502, path);
		await expect(fetchComponentPage("shadcn-ui", "x")).rejects.toThrow(
			"API error 502"
		);
	});

	test("a component card gets empty lists and text for missing fields", () => {
		const card = mapComponentRecord(
			{
				_id: "c1",
				name: "Button",
				slug: "button",
				tagline: "A button",
				pricing: "free",
				featured: false,
				sponsored: false,
			} as never,
			"shadcn-ui"
		);

		expect(card).toMatchObject({
			_id: "c1",
			componentLibrarySlug: "shadcn-ui",
			categories: [],
			description: "",
			screenshots: [],
			tags: [],
		});
	});
});
