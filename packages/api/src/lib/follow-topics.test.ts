import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../test-fixtures/memory-model.ts";

// Topics as follows: one follow for every spelling, no stats, and a daily
// summary that is off until it is turned on.

const db = {
	AlertSettings: memoryModel([]),
	Brand: memoryModel([]),
	BuilderProfile: memoryModel([]),
	connectMongo: () => Promise.resolve(),
	Entry: memoryModel([]),
	Follow: memoryModel([]),
	FollowDay: memoryModel([]),
	News: memoryModel([]),
};

mock.module("@updatenight/db", () => db);

const {
	countFollowing,
	findFollowTarget,
	findOwnPerson,
	followTarget,
	listFollowing,
	unfollowTarget,
} = await import("./follows.ts");
const { setTopicDaily } = await import("./follow-topics.ts");

async function targetOf(kind: "category" | "tag", key: string) {
	const target = await findFollowTarget(kind, key);
	if (!target) {
		throw new Error(`no target for ${key}`);
	}
	return target;
}

beforeEach(() => {
	for (const store of Object.values(db)) {
		if ("rows" in store) {
			store.rows.length = 0;
		}
	}
	db.Entry.rows.push({ _id: "e1", status: "published", tags: ["ai-agents"] });
	db.News.rows.push({ _id: "n1", status: "published", topics: ["openai"] });
});

describe("the topic a key names", () => {
	it("is one tag for every spelling", async () => {
		for (const key of ["ai-agents", "AI Agents", "agents"]) {
			expect(await findFollowTarget("tag", key)).toMatchObject({
				key: "ai-agents",
				name: "#ai-agents",
				targetId: "ai-agents",
			});
		}
		expect(await findFollowTarget("tag", "OpenAI")).not.toBeNull();
	});

	it("is a category of the one list", async () => {
		expect(await findFollowTarget("category", "developer-tools")).toMatchObject(
			{ key: "developer-tools", name: "Developer Tools" }
		);
		expect(await findFollowTarget("category", "nothing")).toBeNull();
	});

	it("is a tag that something carries or somebody follows", async () => {
		expect(await findFollowTarget("tag", "gone")).toBeNull();
		db.Follow.rows.push({
			_id: "f1",
			followerId: "ada",
			targetId: "gone",
			targetKind: "tag",
		});
		expect(await findFollowTarget("tag", "gone")).not.toBeNull();
	});
});

describe("following a topic", () => {
	it("makes one follow for two spellings, without owner stats", async () => {
		expect(await followTarget(await targetOf("tag", "agents"), "ada")).toBe(
			true
		);
		expect(await followTarget(await targetOf("tag", "AI Agents"), "ada")).toBe(
			false
		);
		expect(db.Follow.rows).toHaveLength(1);
		expect(db.FollowDay.rows).toHaveLength(0);
	});

	it("lists topics apart from people, and counts them", async () => {
		db.BuilderProfile.rows.push({
			displayName: "Ada",
			handle: "ada",
			isPublic: true,
			userId: "ada",
		});
		await followTarget(await targetOf("tag", "agents"), "ada");
		await followTarget(await targetOf("category", "developer-tools"), "ada");
		const ada = await findOwnPerson("ada");
		if (!ada) {
			throw new Error("no profile");
		}
		const list = await listFollowing(ada);
		expect(list.items).toEqual([]);
		expect(list.topics?.map(({ name }) => name).toSorted()).toEqual([
			"#ai-agents",
			"Developer Tools",
		]);
		expect(await countFollowing(ada)).toBe(2);
		expect(await listFollowing(ada, 2)).not.toHaveProperty("topics");
	});
});

describe("the daily summary of a topic", () => {
	const NOW = new Date("2026-12-20T02:00:00.000Z");

	it("is off until it is turned on, and off again with a new follow", async () => {
		const target = await targetOf("tag", "ai-agents");
		await followTarget(target, "ada");
		expect(db.Follow.rows[0]?.dailySince).toBeUndefined();
		expect(await setTopicDaily(target, "ada", true, NOW)).toBe(true);
		expect(db.Follow.rows[0]?.dailySince).toEqual(NOW);
		await unfollowTarget(target, "ada");
		await followTarget(target, "ada");
		expect(db.Follow.rows[0]?.dailySince).toBeUndefined();
	});

	it("keeps its first date, and goes when it is turned off", async () => {
		const target = await targetOf("tag", "ai-agents");
		await followTarget(target, "ada");
		await setTopicDaily(target, "ada", true, NOW);
		await setTopicDaily(target, "ada", true, new Date());
		expect(db.Follow.rows[0]?.dailySince).toEqual(NOW);
		await setTopicDaily(target, "ada", false);
		expect(db.Follow.rows[0]?.dailySince).toBeUndefined();
	});

	it("needs the follow", async () => {
		const target = await targetOf("tag", "ai-agents");
		expect(await setTopicDaily(target, "ada", true)).toBe(false);
	});

	it("adds the kind to a list of alerts that was picked before", async () => {
		db.AlertSettings.rows.push({
			_id: "s1",
			pushTypes: ["reply"],
			userId: "ada",
		});
		const target = await targetOf("tag", "ai-agents");
		await followTarget(target, "ada");
		await setTopicDaily(target, "ada", true);
		expect(db.AlertSettings.rows[0]).toMatchObject({
			pushTypes: ["reply", "topic"],
		});
		expect(db.AlertSettings.rows[0]).not.toHaveProperty("telegramTypes");
	});
});
