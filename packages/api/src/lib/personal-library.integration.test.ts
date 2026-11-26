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
	deletePersonalCollection,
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
// The tests below hold on both paths: in a transaction on a replica set, and
// with single conditional writes on a standalone mongod.
integration(
	"concurrent saves of one entry create one save and all answer with it",
	async () => {
		const userId = objectId();
		const entryId = objectId();
		const results = await Promise.all(
			Array.from({ length: 20 }, () => createPersonalSave(userId, { entryId }))
		);
		expect(new Set(results.map((save) => save._id.toString())).size).toBe(1);
		expect(await Save.countDocuments({ userId, organizationId: null })).toBe(1);
	},
	60_000
);
integration(
	"saves that predate the cap bookkeeping still count toward the free cap under concurrency",
	async () => {
		const userId = objectId();
		// Written the way a paid plan or an older version wrote them.
		await Save.create(
			Array.from({ length: 4 }, () => ({
				userId,
				entryId: objectId(),
				organizationId: null,
			}))
		);
		const results = await Promise.allSettled(
			Array.from({ length: 12 }, () =>
				createPersonalSave(userId, { entryId: objectId() })
			)
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(1);
		expect(
			results.filter(
				(result) =>
					result.status === "rejected" &&
					result.reason instanceof LibraryLimitError
			)
		).toHaveLength(11);
		expect(await Save.countDocuments({ userId, organizationId: null })).toBe(5);

		const overCap = objectId();
		await Save.create(
			Array.from({ length: 7 }, () => ({
				userId: overCap,
				entryId: objectId(),
				organizationId: null,
			}))
		);
		await expect(
			createPersonalSave(overCap, { entryId: objectId() })
		).rejects.toBeInstanceOf(LibraryLimitError);
		const saves = await Save.find({ userId: overCap, organizationId: null });
		for (const save of saves.slice(0, 3)) {
			await deletePersonalSave(overCap, { saveId: save._id.toString() });
		}
		const refill = await Promise.allSettled(
			Array.from({ length: 6 }, () =>
				createPersonalSave(overCap, { entryId: objectId() })
			)
		);
		expect(
			refill.filter((result) => result.status === "fulfilled")
		).toHaveLength(1);
		expect(
			await Save.countDocuments({ userId: overCap, organizationId: null })
		).toBe(5);
	},
	60_000
);
integration(
	"a folder deleted while saves are written is left on no save, and stays unusable",
	async () => {
		const userId = objectId();
		await Subscription.create({
			userId,
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() + 86_400_000),
		});
		const folder = await createPersonalCollection(userId, "Short lived");
		const folderId = folder._id.toString();
		const kept = await createPersonalSave(userId, {
			entryId: objectId(),
			collectionIds: [folderId],
		});
		const writes = Array.from({ length: 12 }, () =>
			createPersonalSave(userId, {
				entryId: objectId(),
				collectionIds: [folderId],
			})
		);
		const [deleted] = await Promise.all([
			deletePersonalCollection(userId, folderId),
			Promise.allSettled(writes),
		]);
		expect(deleted).not.toBeNull();
		expect(
			await Save.countDocuments({
				userId,
				organizationId: null,
				collectionIds: folder._id,
			})
		).toBe(0);
		await expect(
			updatePersonalSave(userId, kept._id.toString(), {
				collectionIds: [folderId],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
		// Another user's delete call neither removes a folder nor touches saves.
		const other = await createPersonalCollection(userId, "Other");
		expect(
			await deletePersonalCollection(objectId(), other._id.toString())
		).toBeNull();
		expect(await Collection.countDocuments({ _id: other._id })).toBe(1);
	},
	60_000
);
