import { describe, expect, it } from "bun:test";
import { configure, deleted, found, stubs } from "./index.fixtures.ts";

const own = [{ userId: "user-1" }];

describe("removing an account", () => {
	it("deletes the drafts and linked accounts of that member only", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before({
			email: "ada@example.test",
			id: "user-1",
		});

		expect(deleted).toMatchObject({
			article_drafts: own,
			cross_post_jobs: own,
			linked_social_accounts: own,
			post_drafts: own,
			social_link_states: own,
		});
	});

	it("deletes that member's own domain proofs and no team's", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before({
			email: "ada@example.test",
			id: "user-1",
		});

		expect(deleted.domainverifications).toEqual([{ orgId: "user:user-1" }]);
	});

	it("deletes the direct messages of that member with everything about them", async () => {
		const { auth } = configure();
		stubs.found.direct_conversations = [{ _id: "c1" }, { _id: "c2" }];

		await auth.databaseHooks.user.delete.before({
			email: "ada@example.test",
			id: "user-1",
		});

		const messages = {
			$or: [{ conversationId: { $in: ["c1", "c2"] } }, { senderId: "user-1" }],
		};
		expect(found.direct_conversations).toEqual([{ members: "user-1" }]);
		expect(deleted).toEqual({
			article_drafts: own,
			cross_post_jobs: own,
			direct_conversations: [{ members: "user-1" }],
			// Before and after the conversations.
			direct_messages: [messages, messages],
			domainverifications: [{ orgId: "user:user-1" }],
			linked_social_accounts: own,
			message_settings: own,
			post_drafts: own,
			reports: [
				{
					$or: [{ reporterId: "user-1" }, { "message.authorId": "user-1" }],
					targetType: "message",
				},
			],
			social_link_states: own,
			user_blocks: [
				{ $or: [{ blockerId: "user-1" }, { blockedId: "user-1" }] },
			],
		});
	});
});
