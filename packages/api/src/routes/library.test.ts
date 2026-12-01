import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { ENTRY_LIST_FIELDS } from "../lib/entry-list-query.ts";

const componentPreview = { type: "demo", demoId: "button" } as const;
const savedComponent = {
	_id: { toString: () => "component-1" },
	componentLibrarySlug: "shadcn-ui",
	componentPreview,
	componentSlug: "button",
	kind: "component",
	name: "Button",
	slug: "library-1-button",
	tagline: "Accessible action control",
};
const saves = [
	{
		_id: "save-1",
		collectionIds: [],
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		entryId: savedComponent,
	},
];
const lean = mock(async () => saves);
const populate = mock(() => ({ lean }));
const sort = mock(() => ({ populate }));
const find = mock(() => ({ sort }));

mock.module("@updatenight/db", () => ({
	Collection: {},
	Save: { find },
	Subscription: {},
}));

const { library } = await import("./library.ts");

function authenticatedLibraryApi() {
	return appWithViewer("/api/library", library, () => ({
		id: "user-1",
		email: "builder@example.com",
	}));
}

beforeEach(() => {
	lean.mockClear();
	populate.mockClear();
	sort.mockClear();
	find.mockClear();
});

describe("saved component previews", () => {
	it("returns nested component preview metadata for the Library cards", async () => {
		const response = await authenticatedLibraryApi().request("/api/library");
		const data = (await response.json()) as Array<{
			entryId: Record<string, unknown>;
		}>;

		expect(response.status).toBe(200);
		expect(find).toHaveBeenCalledWith({
			userId: "user-1",
			organizationId: null,
		});
		expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
		expect(populate).toHaveBeenCalledWith({
			path: "entryId",
			select: ENTRY_LIST_FIELDS,
		});
		expect(data[0]?.entryId).toMatchObject({
			kind: "component",
			componentLibrarySlug: "shadcn-ui",
			componentSlug: "button",
			componentPreview,
		});
	});
});
