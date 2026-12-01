import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { TIER_QUOTAS } from "@updatenight/config";
import { MongoClient } from "mongodb";

const uri = process.env.QUOTA_TEST_MONGO_URL;
const mongo = uri ? new MongoClient(uri) : null;
const database = mongo?.db(
	`quota_security_${crypto.randomUUID().replaceAll("-", "")}`
);
mock.module("@updatenight/db", () => ({ client: { db: () => database } }));
const { checkAndConsumeQuota, consumeQuota, getOrCreatePersonalOrg } =
	await import("./quota");
const integrationTest = uri ? test : test.skip;

beforeAll(async () => {
	await mongo?.connect();
});
afterAll(async () => {
	await database?.dropDatabase();
	await mongo?.close();
});

function burst(
	orgId: string,
	tier: string,
	type: "search" | "chat",
	n: number
) {
	return Promise.all(
		Array.from({ length: n }, () => checkAndConsumeQuota(orgId, tier, type))
	);
}

integrationTest(
	"concurrent searches cannot overspend the daily limit",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		const limit = TIER_QUOTAS.free.searchPerDay;
		await database.collection("organization").insertOne({ id: "concurrent" });
		const results = await burst("concurrent", "free", "search", limit + 100);
		expect(results.filter(Boolean)).toHaveLength(limit);
		const organization = await database
			.collection("organization")
			.findOne({ id: "concurrent" });
		expect(organization?.searchWindowUsed).toBe(limit);
		expect(organization?.searchWeekUsed).toBe(limit);
		expect(await consumeQuota("concurrent", "free", "search")).toMatchObject({
			allowed: false,
			reason: "daily_limit",
		});

		// Search has no weekly limit: a new day gives the full daily limit again,
		// however much the week counter holds.
		await database
			.collection("organization")
			.updateOne(
				{ id: "concurrent" },
				{ $set: { searchWindowStart: new Date(0).toISOString() } }
			);
		expect(await checkAndConsumeQuota("concurrent", "free", "search")).toBe(
			true
		);
		expect(await checkAndConsumeQuota("missing", "free", "search")).toBe(false);
	}
);

integrationTest(
	"the free chat trial is a weekly limit that a new day does not refill",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		const limit = TIER_QUOTAS.free.chatPerWeek;
		await database.collection("organization").insertOne({ id: "trial" });
		const results = await burst("trial", "free", "chat", 100);
		expect(results.filter(Boolean)).toHaveLength(limit);

		await database
			.collection("organization")
			.updateOne(
				{ id: "trial" },
				{ $set: { chatWindowStart: new Date(0).toISOString() } }
			);
		expect(await consumeQuota("trial", "free", "chat")).toMatchObject({
			allowed: false,
			reason: "weekly_limit",
		});
		// A plan name that is not known is held to the same trial.
		expect(await checkAndConsumeQuota("trial", "enterprise", "chat")).toBe(
			false
		);

		await database
			.collection("organization")
			.updateOne({ id: "trial" }, { $set: { chatWeekReset: "previous-week" } });
		const nextWeek = await burst("trial", "free", "chat", 100);
		expect(nextWeek.filter(Boolean)).toHaveLength(limit);
	}
);

integrationTest(
	"paid chat is held to the daily and to the weekly limit",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		const { chatPerDay, chatPerWeek } = TIER_QUOTAS.pro;
		await database.collection("organization").insertOne({ id: "paid" });
		const day = await burst("paid", "pro", "chat", chatPerDay + 40);
		expect(day.filter(Boolean)).toHaveLength(chatPerDay);
		expect(await consumeQuota("paid", "pro", "chat")).toMatchObject({
			allowed: false,
			reason: "daily_limit",
		});

		await database.collection("organization").updateOne(
			{ id: "paid" },
			{
				$set: {
					chatWindowStart: new Date(0).toISOString(),
					chatWeekUsed: chatPerWeek - 1,
				},
			}
		);
		const week = await burst("paid", "pro", "chat", 50);
		expect(week.filter(Boolean)).toHaveLength(1);
		expect(await consumeQuota("paid", "pro", "chat")).toMatchObject({
			allowed: false,
			reason: "weekly_limit",
		});
	}
);

integrationTest(
	"concurrent first use creates one personal organization and preserves membership",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		const ids = await Promise.all(
			Array.from({ length: 50 }, () =>
				getOrCreatePersonalOrg("new-user", "User", "user@example.com")
			)
		);
		expect(new Set(ids).size).toBe(1);
		expect(
			await database.collection("organization").countDocuments({ id: ids[0] })
		).toBe(1);
		expect(
			await database.collection("member").countDocuments({ userId: "new-user" })
		).toBe(1);
		expect(
			await getOrCreatePersonalOrg("new-user", "Changed", "user@example.com")
		).toBe(ids[0]);
		expect(
			(await database.collection("member").findOne({ userId: "new-user" }))
				?.role
		).toBe("owner");
	}
);

integrationTest(
	"a stored id of somebody else's organization is not taken for the personal one",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		await database.collection("organization").insertOne({
			id: "victim-org",
			isPersonal: true,
			searchWindowUsed: 3,
		});
		await database
			.collection("member")
			.insertOne({ userId: "victim", organizationId: "victim-org" });
		await database
			.collection<{ _id: string; personalOrgId: string }>("user")
			.insertOne({ _id: "intruder", personalOrgId: "victim-org" });

		const orgId = await getOrCreatePersonalOrg(
			"intruder",
			"Intruder",
			"intruder@example.com"
		);

		expect(orgId).not.toBe("victim-org");
		expect(
			await database
				.collection("member")
				.countDocuments({ userId: "intruder", organizationId: orgId })
		).toBe(1);
		expect(
			(await database.collection("user").findOne({ _id: "intruder" as never }))
				?.personalOrgId
		).toBe(orgId);
		expect(
			(await database.collection("organization").findOne({ id: "victim-org" }))
				?.searchWindowUsed
		).toBe(3);
	}
);

integrationTest(
	"a stored id shaped like a query operator never reaches a query",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		await database.collection("organization").insertOne({
			id: "operator-victim-org",
			isPersonal: true,
			searchWindowUsed: 5,
		});
		await database
			.collection("member")
			.insertOne({ userId: "injector", organizationId: "some-team" });
		await database
			.collection<{ _id: string; personalOrgId: unknown }>("user")
			.insertOne({ _id: "injector", personalOrgId: { $ne: null } });

		const orgId = await getOrCreatePersonalOrg(
			"injector",
			"Injector",
			"injector@example.com"
		);

		expect(typeof orgId).toBe("string");
		expect(orgId.startsWith("personal-")).toBe(true);
		expect(
			(
				await database
					.collection("organization")
					.findOne({ id: "operator-victim-org" })
			)?.searchWindowUsed
		).toBe(5);
	}
);
