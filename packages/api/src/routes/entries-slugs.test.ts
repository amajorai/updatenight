import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";

let filters: Record<string, unknown>[] = [];
const log: QueryLog = {};

mock.module("@updatenight/db", () => ({
	Brand: { findById: () => fakeQuery(() => null, log) },
	Entry: {
		aggregate: () => [],
		countDocuments: (filter: Record<string, unknown>) => {
			filters.push(filter);
			return 0;
		},
		find: (filter: Record<string, unknown>) => {
			filters.push(filter);
			return fakeQuery(() => [], log);
		},
	},
}));

const { entries } = await import("./entries.ts");

beforeEach(() => {
	filters = [];
});

describe("a list of named entries", () => {
	it("reads and counts only those slugs, with the other filters", async () => {
		const res = await entries.request("/?kind=tool&slugs=codex-cli,%20aider");
		expect(res.status).toBe(200);
		// The page and its count, and no query for paid entries.
		expect(filters).toHaveLength(2);
		for (const filter of filters) {
			expect(filter).toMatchObject({
				kind: "tool",
				slug: { $in: ["codex-cli", "aider"] },
				status: "published",
			});
		}
	});

	it("drops what is not a slug, and finds nothing when none is left", async () => {
		await entries.request("/?kind=tool&slugs=%24ne,a%20b,%7B%7D,,-x");
		expect(filters[0]?.slug).toEqual({ $in: [] });
	});

	it("takes no more than 200 slugs", async () => {
		const many = Array.from({ length: 300 }, (_, i) => `a${i}`).join(",");
		await entries.request(`/?kind=tool&slugs=${many}`);
		expect((filters[0]?.slug as { $in: string[] }).$in).toHaveLength(200);
		const long = await entries.request(`/?slugs=${"a".repeat(4001)}`);
		expect(long.status).toBe(400);
	});

	it("leaves an ordinary list as it was", async () => {
		await entries.request("/?kind=tool");
		expect(filters.some((filter) => "slug" in filter)).toBe(false);
	});
});
