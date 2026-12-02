import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

// Which list filter the entries route builds for single components.
let listFilter: Record<string, unknown> | undefined;

mock.module("@updatenight/db", () => ({
	Brand: { findById: mock(() => fakeQuery(() => null, {})) },
	Entry: {
		aggregate: mock(() => []),
		countDocuments: mock((filter: Record<string, unknown>) => {
			listFilter = filter;
			return 0;
		}),
		find: mock((filter: Record<string, unknown>) => {
			if (!("categorySponsorUntil" in filter)) {
				listFilter = filter;
			}
			return fakeQuery(() => [], {});
		}),
		findOne: mock(() => fakeQuery(() => null, {})),
	},
}));

const { entries } = await import("./entries.ts");

beforeEach(() => {
	listFilter = undefined;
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
		expect(listFilter).toEqual({ status: "published", kind: "component" });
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
