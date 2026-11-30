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
const limited = (results: PromiseSettledResult<unknown>[]) =>
	results.filter(
		(result) =>
			result.status === "rejected" && result.reason instanceof LibraryLimitError
	);
const fulfilled = (results: PromiseSettledResult<unknown>[]) =>
	results.filter((result) => result.status === "fulfilled");
integration(
	"free saves are not capped, duplicate saves are idempotent, and deletion works",
	async () => {
		const userId = objectId();
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, () =>
				createPersonalSave(userId, { entryId: objectId(), collectionIds: [] })
			)
		);
		expect(fulfilled(results)).toHaveLength(30);
		const saves = await Save.find({ userId, organizationId: null });
		expect(saves).toHaveLength(30);
		const duplicate = await createPersonalSave(userId, {
			entryId: saves[0].entryId.toString(),
		});
		expect(duplicate._id.toString()).toBe(saves[0]._id.toString());
		await deletePersonalSave(userId, { saveId: saves[0]._id.toString() });
		expect(await Save.countDocuments({ userId, organizationId: null })).toBe(
			29
		);
	},
	120_000
);
integration(
	"a free account holds exactly three folders under concurrency, and a delete frees one",
	async () => {
		const userId = objectId();
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, (_, index) =>
				createPersonalCollection(userId, `Folder ${index}`)
			)
		);
		expect(fulfilled(results)).toHaveLength(3);
		expect(limited(results)).toHaveLength(27);
		expect(await Collection.countDocuments({ userId })).toBe(3);

		// The slot is bookkeeping: clients do not see it.
		const created = fulfilled(results)[0] as PromiseFulfilledResult<{
			toJSON(): Record<string, unknown>;
		}>;
		expect("freeFolderSlot" in created.value.toJSON()).toBe(false);
		const listed = await Collection.find({ userId }).lean();
		expect(listed.every((folder) => !("freeFolderSlot" in folder))).toBe(true);

		const [first] = await Collection.find({ userId });
		await deletePersonalCollection(userId, first._id.toString());
		const refill = await Promise.allSettled(
			Array.from({ length: 10 }, () =>
				createPersonalCollection(userId, "Again")
			)
		);
		expect(fulfilled(refill)).toHaveLength(1);
		expect(await Collection.countDocuments({ userId })).toBe(3);

		// A free user files saves into folders of their own, not of others.
		const [mine] = await Collection.find({ userId });
		const saved = await createPersonalSave(userId, {
			entryId: objectId(),
			collectionIds: [mine._id.toString()],
		});
		expect(saved.collectionIds.map(String)).toEqual([mine._id.toString()]);
		await expect(
			createPersonalSave(objectId(), {
				entryId: objectId(),
				collectionIds: [mine._id.toString()],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
	},
	120_000
);
integration(
	"folders from a paid plan count toward the free limit once the plan has ended",
	async () => {
		const userId = objectId();
		await Subscription.create({
			userId,
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() + 86_400_000),
		});
		const paid = await Promise.all(
			Array.from({ length: 5 }, (_, index) =>
				createPersonalCollection(userId, `Paid ${index}`)
			)
		);
		expect(paid).toHaveLength(5);
		const saves = await Promise.all(
			Array.from({ length: 8 }, () =>
				createPersonalSave(userId, {
					entryId: objectId(),
					collectionIds: [paid[0]._id.toString()],
				})
			)
		);
		expect(saves[0].collectionIds.map(String)).toEqual([
			paid[0]._id.toString(),
		]);

		await Subscription.updateOne(
			{ userId },
			{ $set: { expiresAt: new Date(0) } }
		);
		// Over the limit: no new folder, and the folders there are stay.
		await expect(
			createPersonalCollection(userId, "One more")
		).rejects.toBeInstanceOf(LibraryLimitError);
		expect(await Collection.countDocuments({ userId })).toBe(5);
		// Saving and filing into existing folders still work on the free plan.
		await createPersonalSave(userId, {
			entryId: objectId(),
			collectionIds: [paid[1]._id.toString()],
		});
		const cleared = await updatePersonalSave(userId, saves[0]._id.toString(), {
			collectionIds: [],
		});
		expect(cleared.collectionIds).toHaveLength(0);

		// Down to two folders: one more fits, the next does not.
		for (const folder of paid.slice(0, 3)) {
			await deletePersonalCollection(userId, folder._id.toString());
		}
		const refill = await Promise.allSettled(
			Array.from({ length: 6 }, () => createPersonalCollection(userId, "New"))
		);
		expect(fulfilled(refill)).toHaveLength(1);
		expect(limited(refill)).toHaveLength(5);
		expect(await Collection.countDocuments({ userId })).toBe(3);

		const otherUser = objectId();
		expect(
			await deletePersonalSave(otherUser, { saveId: saves[1]._id.toString() })
		).toBeNull();
		expect(
			await deletePersonalSave(userId, { saveId: saves[1]._id.toString() })
		).not.toBeNull();
	},
	120_000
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
