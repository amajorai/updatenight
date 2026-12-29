import { describe, expect, it } from "bun:test";
import { configure, deleted } from "./index.fixtures.ts";

describe("removing an account", () => {
	it("deletes the drafts and linked accounts of that member only", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before({
			email: "ada@example.test",
			id: "user-1",
		});

		const own = [{ userId: "user-1" }];
		expect(deleted).toEqual({
			article_drafts: own,
			cross_post_jobs: own,
			linked_social_accounts: own,
			post_drafts: own,
			social_link_states: own,
		});
	});
});
