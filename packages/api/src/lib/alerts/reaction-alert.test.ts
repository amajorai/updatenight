import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// Reactions to a post tell its author once a day for each person.

const posts = memoryModel([]);
const profiles = memoryModel([]);
const sent = mock(async (_userId: string, _alert: unknown) => undefined);

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	CommunityPost: posts,
	connectMongo: () => Promise.resolve(),
}));
mock.module("./config.ts", () => ({
	alertsOn: () => true,
	availableAlertTypes: () => ["reaction"],
}));
mock.module("./deliver.ts", () => ({ deliverAlert: sent }));

const { alertReaction } = await import("./reaction-alert.ts");

const POST_ID = "aa0000000000000000000001";
const DAY_MS = 24 * 60 * 60 * 1000;
const react = (actorId: string, emoji = "🔥") =>
	alertReaction({
		actorId,
		emoji,
		isReply: false,
		ownerId: "ada",
		postId: POST_ID,
		text: "Shipped v1",
	});

beforeEach(() => {
	posts.rows.length = 0;
	posts.rows.push({ _id: POST_ID, authorId: "ada", reactionAlerts: [] });
	sent.mockClear();
});

describe("the alert about a reaction", () => {
	it("goes out once a day for each person", async () => {
		await react("ben");
		await react("ben", "👍");
		expect(sent).toHaveBeenCalledTimes(1);
		expect(sent.mock.calls[0]?.[0]).toBe("ada");
		await react("cleo");
		expect(sent).toHaveBeenCalledTimes(2);

		const marks = posts.rows[0]?.reactionAlerts as { at: Date }[];
		for (const mark of marks) {
			mark.at = new Date(Date.now() - DAY_MS - 1000);
		}
		await react("ben");
		expect(sent).toHaveBeenCalledTimes(3);
	});

	it("stays away for the author's own reaction", async () => {
		await react("ada");
		expect(sent).not.toHaveBeenCalled();
	});
});
