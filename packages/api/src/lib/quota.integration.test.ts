import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { MongoClient } from "mongodb";

const uri = process.env.QUOTA_TEST_MONGO_URL;
const mongo = uri ? new MongoClient(uri) : null;
const database = mongo?.db(
	`quota_security_${crypto.randomUUID().replaceAll("-", "")}`
);
mock.module("@updatenight/db", () => ({ client: { db: () => database } }));
const { checkAndConsumeQuota, getOrCreatePersonalOrg } = await import(
	"./quota"
);
const integrationTest = uri ? test : test.skip;

beforeAll(async () => {
	await mongo?.connect();
});
afterAll(async () => {
	await database?.dropDatabase();
	await mongo?.close();
});

integrationTest(
	"concurrent requests cannot overspend either quota window",
	async () => {
		if (!database) {
			throw new Error("Missing test database");
		}
		await database.collection("organization").insertOne({ id: "concurrent" });
		const results = await Promise.all(
			Array.from({ length: 100 }, () =>
				checkAndConsumeQuota("concurrent", "free", "search")
			)
		);
		expect(results.filter(Boolean)).toHaveLength(3);
		const organization = await database
			.collection("organization")
			.findOne({ id: "concurrent" });
		expect(organization?.searchWindowUsed).toBe(3);
		expect(organization?.searchWeekUsed).toBe(3);
		await database.collection("organization").updateOne(
			{ id: "concurrent" },
			{
				$set: {
					searchWindowStart: new Date(0).toISOString(),
					searchWeekUsed: 9,
				},
			}
		);
		const weekly = await Promise.all(
			Array.from({ length: 100 }, () =>
				checkAndConsumeQuota("concurrent", "free", "search")
			)
		);
		expect(weekly.filter(Boolean)).toHaveLength(1);
		await database.collection("organization").updateOne(
			{ id: "concurrent" },
			{
				$set: {
					searchWindowStart: new Date(0).toISOString(),
					searchWeekReset: "previous-week",
				},
			}
		);
		expect(await checkAndConsumeQuota("concurrent", "free", "search")).toBe(
			true
		);
		expect(await checkAndConsumeQuota("missing", "free", "search")).toBe(false);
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
