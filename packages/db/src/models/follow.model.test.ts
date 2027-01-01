import { describe, expect, it } from "bun:test";
import { Follow } from "./follow.model";
import { FollowDay } from "./follow-day.model";

const indexOf = (
	model: typeof Follow,
	keys: Record<string, number>
): Record<string, unknown> | undefined =>
	model.schema
		.indexes()
		.find(([index]) => JSON.stringify(index) === JSON.stringify(keys))?.[1];

describe("follow indexes", () => {
	it("keeps one follow per user and target", () => {
		expect(
			indexOf(Follow, { followerId: 1, targetKind: 1, targetId: 1 })
		).toMatchObject({ unique: true });
	});

	it("lists a target's followers and a user's follows newest first", () => {
		expect(
			indexOf(Follow, { targetKind: 1, targetId: 1, createdAt: -1 })
		).toBeDefined();
		expect(indexOf(Follow, { followerId: 1, createdAt: -1 })).toBeDefined();
	});

	it("keeps one count per target and day", () => {
		expect(
			indexOf(FollowDay, { targetKind: 1, targetId: 1, day: 1 })
		).toMatchObject({ unique: true });
	});

	it("finds who gets daily summaries", () => {
		expect(indexOf(Follow, { dailySince: 1 })).toHaveProperty(
			"partialFilterExpression"
		);
	});

	it("takes people, publishers, tags and categories", () => {
		for (const targetKind of ["person", "publisher", "tag", "category"]) {
			const follow = new Follow({
				followerId: "u1",
				targetId: "t1",
				targetKind,
			});
			expect(follow.validateSync()).toBeUndefined();
			expect(follow.dailySince).toBeUndefined();
		}
	});

	it("takes nothing else", () => {
		const follow = new Follow({
			followerId: "u1",
			targetId: "t1",
			targetKind: "robot",
		});
		expect(follow.validateSync()?.errors.targetKind).toBeDefined();
	});
});
