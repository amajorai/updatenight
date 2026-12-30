import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";

// What the AI chat reads of a member's saved tools. The database is stubbed.
let saves: { entryId: Record<string, unknown> | null }[] = [];
let query: QueryLog = {};
const find = mock((_filter: Record<string, unknown>) =>
	fakeQuery(() => saves, query)
);

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Save: { find },
}));

const { findSavedTools } = await import("./agent-read-tools.ts");

beforeEach(() => {
	saves = [];
	query = {};
	find.mockClear();
});

describe("findSavedTools", () => {
	it("asks for the member's own saves with published entries only", async () => {
		await findSavedTools("user-1", {});

		expect(find.mock.calls[0]?.[0]).toEqual({
			userId: "user-1",
			organizationId: null,
		});
		expect(query.populate).toMatchObject({
			path: "entryId",
			match: { status: "published" },
		});
	});

	it("leaves out a save whose entry is not on the site", async () => {
		saves = [
			{ entryId: null },
			{
				entryId: {
					kind: "tool",
					name: "Live tool",
					slug: "live-tool",
					tagline: "Still here",
				},
			},
		];

		const found = await findSavedTools("user-1", {});

		expect(found.map((item) => item.slug)).toEqual(["live-tool"]);
	});
});
