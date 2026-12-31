import { beforeEach, describe, expect, it, mock } from "bun:test";

// The vector search, with a stand-in for the Postgres connection.
const LISTS_RE = /lists = (\d+)/;
let asked: string[] = [];
let released: unknown[] = [];
let failOn: string[] = [];

const client = {
	query: (sql: string) => {
		asked.push(sql);
		if (failOn.some((part) => sql.includes(part))) {
			return Promise.reject(new Error(`refused: ${sql.slice(0, 20)}`));
		}
		const rows = sql.includes("top_chunks")
			? [{ entry_id: "e1", kind: "tool", score: "0.9" }]
			: [];
		return Promise.resolve({ rows });
	},
	release: (error?: Error) => released.push(error),
};
mock.module("@updatenight/env/server", () => ({
	env: { EMBEDDING_MODEL: "model-a", POSTGRES_URL: "postgres://test.invalid" },
}));
mock.module("pg", () => ({
	Pool: class {
		connect = () => Promise.resolve(client);
	},
}));

const { bootstrapPg, searchByVector } = await import("./pg.ts");

beforeEach(() => {
	asked = [];
	released = [];
	failOn = [];
});

describe("search by meaning", () => {
	it("looks into every list of the index, for this search only", async () => {
		await bootstrapPg();
		const lists = asked.join("\n").match(LISTS_RE)?.[1];
		expect(Number(lists)).toBeGreaterThan(0);

		asked = [];
		expect(await searchByVector({ vec: [1, 0] })).toEqual([
			{ entryId: "e1", kind: "tool", score: 0.9 },
		]);
		expect(asked).toHaveLength(4);
		expect(asked[0]).toBe("BEGIN");
		expect(asked[1]).toBe(`SET LOCAL ivfflat.probes = ${lists}`);
		expect(asked[2]).toContain("top_chunks");
		expect(asked[3]).toBe("COMMIT");
		expect(released.at(-1)).toBeUndefined();
	});

	it("gives the connection back when the search fails", async () => {
		failOn = ["top_chunks"];
		await expect(searchByVector({ vec: [1, 0] })).rejects.toThrow("refused");
		expect(asked.at(-1)).toBe("ROLLBACK");
		expect(released).toEqual([undefined]);
	});

	it("drops a connection that can not roll back", async () => {
		failOn = ["top_chunks", "ROLLBACK"];
		await expect(searchByVector({ vec: [1, 0] })).rejects.toThrow("WITH");
		expect(released).toHaveLength(1);
		expect(released[0]).toBeInstanceOf(Error);
	});
});
