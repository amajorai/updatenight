import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../test-fixtures/memory-model.ts";

// Whose page a follow or a list is about: the person who has the handle now,
// else the one who had it before.

const db = {
	Brand: memoryModel([]),
	BuilderProfile: memoryModel([]),
	connectMongo: () => Promise.resolve(),
	Follow: memoryModel([]),
};

mock.module("@updatenight/db", () => db);

const { findFollowTarget, listFollowing } = await import("./follows.ts");

const ADA = {
	displayName: "Ada",
	earlierHandles: ["ada"],
	handle: "ada-builds",
	isPublic: true,
	userId: "ada-user",
};

beforeEach(() => {
	db.BuilderProfile.rows.length = 0;
	db.BuilderProfile.rows.push({ ...ADA });
});

describe("the person a handle names", () => {
	it("is who has it today", async () => {
		const target = await findFollowTarget("person", "Ada-Builds");
		expect(target).toMatchObject({ key: "ada-builds", targetId: "ada-user" });
	});

	it("is who had it before when nobody has it", async () => {
		const target = await findFollowTarget("person", "Ada");
		expect(target).toMatchObject({ key: "ada-builds", targetId: "ada-user" });
	});

	it("is the new owner once somebody took it", async () => {
		db.BuilderProfile.rows.push({
			...ADA,
			earlierHandles: [],
			handle: "ada",
			userId: "other-user",
		});
		const target = await findFollowTarget("person", "ada");
		expect(target?.targetId).toBe("other-user");
	});

	it("is nobody while the profile is hidden", async () => {
		db.BuilderProfile.rows[0].isPublic = false;
		expect(await findFollowTarget("person", "ada")).toBeNull();
		expect(await findFollowTarget("person", "ada-builds")).toBeNull();
	});
});

describe("a list of a person", () => {
	it("names the handle of today", async () => {
		const target = await findFollowTarget("person", "ada");
		if (!target) {
			throw new Error("no target");
		}
		expect((await listFollowing(target)).key).toBe("ada-builds");
	});
});
