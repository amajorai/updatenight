import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { ENTRY_DETAIL_EXCLUDED_FIELDS } from "../lib/entry-list-query.ts";

// Which list filter the entries route builds for single components.
let listFilter: Record<string, unknown> | undefined;
// The rows of the one component page: its library, then the component.
let library: Record<string, unknown>[] = [];
let component: Record<string, unknown>[] = [];
let componentLog: QueryLog = {};
// Every component with an open page, as the rule for search engines reads them.
let open: Record<string, unknown>[] = [];

mock.module("@updatenight/db", () => ({
	Brand: { findById: mock(() => fakeQuery(() => null, {})) },
	Entry: {
		aggregate: mock(() => []),
		countDocuments: mock((filter: Record<string, unknown>) => {
			listFilter = filter;
			return 0;
		}),
		distinct: mock(() => ["old-ui"]),
		find: mock((filter: Record<string, unknown>) => {
			if ("parentLibraryId" in filter) {
				return fakeQuery(() => component, componentLog);
			}
			if (filter.kind === "component-library") {
				return fakeQuery(() => library, {});
			}
			if (!("categorySponsorUntil" in filter)) {
				listFilter = filter;
			}
			return fakeQuery(() => open, {});
		}),
		findOne: mock(() => fakeQuery(() => null, {})),
	},
}));

const { entries } = await import("./entries.ts");
const { resetIndexableComponents } = await import(
	"../lib/indexable-components.ts"
);

beforeEach(() => {
	listFilter = undefined;
	library = [{ _id: "library-1" }];
	component = [];
	componentLog = {};
	open = [];
	resetIndexableComponents();
});

describe("one component page", () => {
	it("answers the public fields of the component", async () => {
		component = [
			{
				_id: "component-1",
				kind: "component",
				name: "Button",
				source: { kind: "manual" },
			},
		];
		const response = await entries.request("/component/magic-ui/button");

		expect(response.status).toBe(200);
		expect(componentLog.select).toBe(ENTRY_DETAIL_EXCLUDED_FIELDS);
		expect(await response.json()).toEqual({
			_id: "component-1",
			componentLibrarySlug: "magic-ui",
			indexable: false,
			kind: "component",
			name: "Button",
			origin: "curated",
		});
	});

	it("says when search engines may list the page", async () => {
		component = [{ _id: "component-1", kind: "component", name: "Button" }];
		open = [
			{
				_id: "component-1",
				componentPreview: { demoId: "button" },
				description: "A button that says what it does. ".repeat(5),
				installSnippet: "npx shadcn add button",
			},
		];
		const response = await entries.request("/component/magic-ui/button");

		expect(await response.json()).toMatchObject({ indexable: true });
	});

	it("answers 404 for a component the library does not have", async () => {
		const response = await entries.request("/component/magic-ui/missing");

		expect(response.status).toBe(404);
	});
});

describe("components in lists", () => {
	it("leaves single components out of a list without a kind unless asked", async () => {
		await entries.request("/");
		expect(listFilter).toEqual({
			status: "published",
			kind: { $ne: "component" },
		});

		await entries.request("/?includeComponents=true");
		expect(listFilter).toEqual({ status: "published" });

		await entries.request("/?kind=component");
		expect(listFilter).toEqual({
			status: "published",
			kind: "component",
			componentLibrarySlug: { $nin: [null, "", "old-ui"] },
			componentSlug: { $nin: [null, ""] },
		});
	});

	it("accepts library as a short form of componentLibrarySlug", async () => {
		await entries.request("/?kind=component&library=magic-ui");
		expect(listFilter).toEqual({
			status: "published",
			kind: "component",
			componentLibrarySlug: "magic-ui",
		});

		await entries.request("/?library=magic-ui");
		expect(listFilter).toEqual({
			status: "published",
			componentLibrarySlug: "magic-ui",
		});
	});
});
