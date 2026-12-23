import { describe, expect, it } from "bun:test";
import { configure, deleted } from "./index.fixtures.ts";

describe("removing an account", () => {
	it("deletes the drafts of that member, and of nobody else", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before({
			email: "ada@example.test",
			id: "user-1",
		});

		expect(deleted).toEqual({ post_drafts: [{ userId: "user-1" }] });
	});
});
