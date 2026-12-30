import { beforeEach, describe, expect, it } from "bun:test";
import { setAccountRemovalSteps } from "./account-removal-steps.ts";
import { configure, deleted, found, stubs, updated } from "./index.fixtures.ts";

const own = [{ userId: "user-1" }];
const ADA = { email: "ada@example.test", id: "user-1" };

// What the API does outside the database, in the order it was asked for.
let asked: string[] = [];
const steps = (fails?: "endPlan" | "removeLinked") => {
	const step = (name: "endPlan" | "removeLinked") => (userId: string) => {
		asked.push(`${name} ${userId}`);
		return name === fails
			? Promise.reject(new Error(`${name} failed`))
			: Promise.resolve();
	};
	setAccountRemovalSteps({
		endPlan: step("endPlan"),
		removeLinked: step("removeLinked"),
	});
};

beforeEach(() => {
	asked = [];
	steps();
});

describe("removing an account", () => {
	it("deletes what only that member made", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before(ADA);

		expect(asked).toEqual(["endPlan user-1", "removeLinked user-1"]);
		expect(deleted).toMatchObject({
			article_drafts: own,
			builderprofiles: own,
			cross_post_jobs: own,
			linked_social_accounts: own,
			member: own,
			post_drafts: own,
			post_revisions: [{ authorId: "user-1" }],
			showcaseprojects: [{ ownerId: "user-1" }],
			social_link_states: own,
			todoitems: own,
		});
		expect(updated.newslettersubscribers).toEqual([
			{
				filter: { userId: "user-1" },
				update: { $set: { forYou: false }, $unset: { userId: 1 } },
			},
		]);
		expect(deleted.newslettersubscribers).toBeUndefined();
		expect(deleted.subscriptions).toBeUndefined();
	});

	it("deletes that member's own domain proofs and no team's", async () => {
		const { auth } = configure();

		await auth.databaseHooks.user.delete.before(ADA);

		expect(deleted.domainverifications).toEqual([{ orgId: "user:user-1" }]);
	});

	it("deletes the direct messages of that member with everything about them", async () => {
		const { auth } = configure();
		stubs.found.direct_conversations = [{ _id: "c1" }, { _id: "c2" }];

		await auth.databaseHooks.user.delete.before(ADA);

		const messages = {
			$or: [{ conversationId: { $in: ["c1", "c2"] } }, { senderId: "user-1" }],
		};
		expect(found.direct_conversations).toEqual([{ members: "user-1" }]);
		expect(deleted).toMatchObject({
			direct_conversations: [{ members: "user-1" }],
			// Before and after the conversations.
			direct_messages: [messages, messages],
			message_settings: own,
			reports: [
				{
					$or: [{ reporterId: "user-1" }, { "message.authorId": "user-1" }],
					targetType: "message",
				},
			],
			user_blocks: [
				{ $or: [{ blockerId: "user-1" }, { blockedId: "user-1" }] },
			],
		});
	});

	it("deletes a team nobody else is in and frees its publisher pages", async () => {
		const { auth } = configure();
		stubs.found.member = [{ organizationId: "team-1", userId: "user-1" }];

		await auth.databaseHooks.user.delete.before(ADA);

		expect(deleted.organization).toEqual([
			{ $or: [{ _id: "team-1" }, { id: "team-1" }] },
		]);
		expect(updated.brands).toMatchObject([
			{ filter: { orgId: "team-1" }, update: { $set: { verified: false } } },
		]);
	});

	it("keeps a team that has another member", async () => {
		const { auth } = configure();
		stubs.found.member = [
			{ organizationId: "team-1", userId: "user-1" },
			{ organizationId: "team-1", userId: "user-2" },
		];

		await auth.databaseHooks.user.delete.before(ADA);

		expect(deleted.organization).toBeUndefined();
		expect(updated.brands).toBeUndefined();
		expect(deleted.member).toEqual(own);
	});

	it("deletes nothing while a step before it fails", async () => {
		const { auth } = configure();
		for (const failing of ["endPlan", "removeLinked"] as const) {
			steps(failing);
			await expect(auth.databaseHooks.user.delete.before(ADA)).rejects.toThrow(
				`${failing} failed`
			);
		}
		expect(deleted).toEqual({});
		expect(updated).toEqual({});
	});

	it("deletes nothing without an id", async () => {
		const { auth } = configure();
		for (const id of ["", " ", undefined]) {
			await expect(
				auth.databaseHooks.user.delete.before({ ...ADA, id: id as string })
			).rejects.toThrow();
		}
		expect(asked).toEqual([]);
		expect(deleted).toEqual({});
	});
});
