import { afterAll, beforeAll, expect, test } from "bun:test";
import mongoose from "mongoose";

const uri = process.env.LIBRARY_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri.split("?")[0]}library_security_${crypto.randomUUID().replaceAll("-", "")}${uri.includes("?") ? `?${uri.split("?")[1]}` : ""}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-library-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { Save, Collection, Subscription, connectMongo } = await import(
	"@updatenight/db"
);
const {
	createPersonalSave,
	deletePersonalSave,
	createPersonalCollection,
	updatePersonalSave,
	LibraryLimitError,
} = await import("./personal-library");
const integration = uri ? test : test.skip;
beforeAll(async () => {
	if (uri) {
		await connectMongo();
		await Promise.all([Save.init(), Collection.init(), Subscription.init()]);
	}
});
afterAll(async () => {
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});
const objectId = () => new mongoose.Types.ObjectId().toString();
integration(
	"all concurrent free saves share five slots, duplicate saves are idempotent, and deletion frees capacity",
	async () => {
		const userId = objectId();
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, () =>
				createPersonalSave(userId, { entryId: objectId(), collectionIds: [] })
			)
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(5);
		expect(
			results.filter(
				(result) =>
					result.status === "rejected" &&
					result.reason instanceof LibraryLimitError
			)
		).toHaveLength(25);
		const saves = await Save.find({ userId, organizationId: null });
		expect(saves).toHaveLength(5);
		const duplicate = await createPersonalSave(userId, {
			entryId: saves[0].entryId.toString(),
		});
		expect(duplicate._id.toString()).toBe(saves[0]._id.toString());
		await deletePersonalSave(userId, { saveId: saves[0]._id.toString() });
		await createPersonalSave(userId, { entryId: objectId() });
		expect(await Save.countDocuments({ userId, organizationId: null })).toBe(5);
	},
	60_000
);
integration(
	"paid libraries preserve owned collections, expired plans lose writes but retain existing assignments and deletion",
	async () => {
		const userId = objectId();
		const otherUser = objectId();
		await Subscription.create({
			userId,
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() + 86_400_000),
		});
		const folder = await createPersonalCollection(userId, "Projects");
		const saves = await Promise.all(
			Array.from({ length: 8 }, () =>
				createPersonalSave(userId, {
					entryId: objectId(),
					collectionIds: [folder._id.toString()],
				})
			)
		);
		expect(saves).toHaveLength(8);
		expect(saves[0].collectionIds.map(String)).toEqual([folder._id.toString()]);
		const free = await createPersonalSave(otherUser, {
			entryId: objectId(),
			collectionIds: [folder._id.toString()],
		});
		expect(free.collectionIds).toHaveLength(0);
		await Subscription.updateOne(
			{ userId },
			{ $set: { expiresAt: new Date(0) } }
		);
		await expect(
			createPersonalCollection(userId, "Forbidden")
		).rejects.toBeInstanceOf(LibraryLimitError);
		await expect(
			createPersonalSave(userId, { entryId: objectId() })
		).rejects.toBeInstanceOf(LibraryLimitError);
		const preserved = await updatePersonalSave(
			userId,
			saves[0]._id.toString(),
			{ collectionIds: [] }
		);
		expect(preserved.collectionIds.map(String)).toEqual([
			folder._id.toString(),
		]);
		expect(
			await deletePersonalSave(otherUser, { saveId: saves[0]._id.toString() })
		).toBeNull();
		expect(
			await deletePersonalSave(userId, { saveId: saves[0]._id.toString() })
		).not.toBeNull();
	},
	60_000
);
