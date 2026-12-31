import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

// The list of accounts on the admin Users page, and its search.

const users: Doc[] = [];
mock.module("@updatenight/auth", () => ({ auth: { api: {} } }));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	User: memoryModel(users),
}));

const { adminUsers } = await import("./admin-users.ts");
const app = appWithViewer("/admin", adminUsers, () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
}));

async function found(query: string): Promise<string[]> {
	const response = await app.request(
		`/admin/users?q=${encodeURIComponent(query)}`
	);
	expect(response.status).toBe(200);
	const rows = (await response.json()) as { id: string }[];
	return rows.map((row) => row.id);
}

beforeEach(() => {
	users.splice(
		0,
		users.length,
		{
			_id: "ada",
			createdAt: new Date(2),
			email: "first@example.test",
			name: "Ada (Night) Owl",
		},
		{
			_id: "ben",
			createdAt: new Date(1),
			email: "ben@example.test",
			name: "Ben",
			username: "lantern",
		}
	);
});

describe("the search on the admin users list", () => {
	it("finds an account by its name, user name or email", async () => {
		expect(await found("night")).toEqual(["ada"]);
		expect(await found("lantern")).toEqual(["ben"]);
		expect(await found("FIRST@")).toEqual(["ada"]);
	});

	it("ignores spaces around the words and lists everybody without any", async () => {
		expect(await found("  ben ")).toEqual(["ben"]);
		expect(await found("  ")).toEqual(["ada", "ben"]);
	});

	it("takes the signs of a pattern as plain letters", async () => {
		expect(await found("(night)")).toEqual(["ada"]);
		expect(await found(".*")).toEqual([]);
	});
});
