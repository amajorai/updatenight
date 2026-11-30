import { beforeEach, describe, expect, mock, test } from "bun:test";
import { ApiError } from "./api-error";

let answer: (path: string) => unknown = () => ({});
const serverFetch = mock((path: string): Promise<unknown> => {
	const value = answer(path);
	return value instanceof Error
		? Promise.reject(value)
		: Promise.resolve(value);
});
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const {
	fetchComponentLibraries,
	fetchComponentLibrary,
	fetchComponentPage,
	fetchComponentsForLibrary,
	mapComponentRecord,
} = await import("./component-library-data");

const requested = () => serverFetch.mock.calls.map((call) => call[0]);

beforeEach(() => {
	serverFetch.mockClear();
	answer = () => ({});
});

describe("component library loaders", () => {
	test("the library list passes API failures on, so the page shows its error state", async () => {
		answer = () => ({ items: [{ slug: "shadcn-ui" }] });
		expect(await fetchComponentLibraries()).toEqual([
			{ slug: "shadcn-ui" },
		] as never);

		answer = (path) => new ApiError(503, path);
		await expect(fetchComponentLibraries()).rejects.toThrow("API error 503");
	});

	test("one library: encoded slug, null only for a 404", async () => {
		answer = () => ({ slug: "a b" });
		expect(await fetchComponentLibrary("a b")).toEqual({
			slug: "a b",
		} as never);
		expect(requested()).toEqual(["/api/entries/component-library/a%20b"]);

		answer = (path) => new ApiError(404, path);
		expect(await fetchComponentLibrary("gone")).toBeNull();

		answer = (path) => new ApiError(500, path);
		await expect(fetchComponentLibrary("x")).rejects.toThrow("API error 500");
	});

	test("components of a library are read from every page, in page order", async () => {
		answer = (path) => {
			const page = new URL(path, "https://api.test").searchParams.get("page");
			return { items: [{ slug: `item-${page ?? "1"}` }], pages: 3 };
		};

		const items = await fetchComponentsForLibrary("ui/x");

		expect(items.map((item) => item.slug)).toEqual([
			"item-1",
			"item-2",
			"item-3",
		]);
		expect(requested()).toEqual([
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full",
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full&page=2",
			"/api/entries?kind=component&componentLibrarySlug=ui%2Fx&limit=200&fields=full&page=3",
		]);
	});

	test("a single page or an empty answer asks only once", async () => {
		answer = () => ({ items: [], pages: 0 });
		expect(await fetchComponentsForLibrary("ui")).toEqual([]);
		expect(requested()).toHaveLength(1);
	});

	test("a component page carries the library it was opened from", async () => {
		answer = () => ({ slug: "button", componentLibrarySlug: "other" });

		expect(await fetchComponentPage("shadcn-ui", "button")).toEqual({
			slug: "button",
			componentLibrarySlug: "shadcn-ui",
		} as never);
		expect(requested()).toEqual(["/api/entries/component/shadcn-ui/button"]);

		answer = (path) => new ApiError(404, path);
		expect(await fetchComponentPage("shadcn-ui", "gone")).toBeNull();

		answer = (path) => new ApiError(502, path);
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
