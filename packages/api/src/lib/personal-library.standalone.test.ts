import { beforeEach, describe, expect, it } from "bun:test";
import { QUOTAS } from "@updatenight/config";
import {
	asDriverError,
	createIndex,
	createPersonalCollection,
	createPersonalSave,
	deletePersonalCollection,
	deletePersonalSave,
	entry,
	folders,
	foldersOf,
	LibraryLimitError,
	lockWrites,
	newId,
	paidUsers,
	personalSaves,
	renamePersonalCollection,
	resetStandaloneLibrary,
	saves,
	settled,
	slotWritesBeforeIndex,
	startSession,
	stubs,
	updatePersonalSave,
} from "./personal-library.standalone.fixtures.ts";

beforeEach(resetStandaloneLibrary);

// The order of the first two tests matters: support is detected once per
// process, and the first test runs before that detection.
describe("personal library on a MongoDB without transactions", () => {
	it("does not mistake another transaction failure for a standalone server", async () => {
		for (const failure of [
			Object.assign(new Error("WriteConflict"), { code: 112 }),
			Object.assign(new Error("Some other illegal operation"), { code: 20 }),
			asDriverError(
				Object.assign(new Error("Some other illegal operation"), { code: 20 })
			),
			new Error(
				"Transaction numbers are only allowed on a replica set member or mongos"
			),
		]) {
			stubs.transactionFailure = failure;
			await expect(
				createPersonalSave("user-a", { entryId: entry() })
			).rejects.toBe(failure);
		}
		expect(saves).toHaveLength(0);
		expect(startSession).toHaveBeenCalledTimes(4);
	});

	it("detects the standalone server on the first refusal and stops asking for transactions", async () => {
		startSession.mockClear();
		lockWrites.mockClear();
		const first = await createPersonalSave("user-a", { entryId: entry() });

		expect(first.userId).toBe("user-a");
		expect(startSession).toHaveBeenCalledTimes(1);

		const second = await createPersonalSave("user-a", { entryId: entry() });
		await updatePersonalSave("user-a", second._id, { note: "kept" });
		await deletePersonalSave("user-a", { saveId: second._id });
		await deletePersonalCollection("user-a", newId());

		expect(startSession).toHaveBeenCalledTimes(1);
		expect(lockWrites).toHaveBeenCalledTimes(1);
		expect(personalSaves("user-a")).toHaveLength(1);
	});

	it("does not limit the saves of a free account", async () => {
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, () =>
				createPersonalSave("collector", { entryId: entry() })
			)
		);

		expect(settled(results)).toEqual({ fulfilled: 30, limited: 0 });
		expect(personalSaves("collector")).toHaveLength(30);
	});

	it("creates one save when the same entry is saved twenty times at once", async () => {
		const entryId = entry();
		for (const userId of ["free-user", "paid-user"]) {
			if (userId === "paid-user") {
				paidUsers.add(userId);
			}
			const results = await Promise.all(
				Array.from({ length: 20 }, () =>
					createPersonalSave(userId, { entryId })
				)
			);

			expect(new Set(results.map((save) => save._id)).size).toBe(1);
			expect(personalSaves(userId)).toHaveLength(1);
		}
	});

	it("holds the free folder limit when thirty folder requests race", async () => {
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, (_, index) =>
				createPersonalCollection("racer", `Folder ${index}`)
			)
		);

		expect(settled(results)).toEqual({
			fulfilled: QUOTAS.freeFolderMax,
			limited: 30 - QUOTAS.freeFolderMax,
		});
		expect(foldersOf("racer")).toHaveLength(QUOTAS.freeFolderMax);
		expect(
			foldersOf("racer")
				.map((row) => row.freeFolderSlot)
				.sort()
		).toEqual([0, 1, 2]);
		expect(createIndex).toHaveBeenCalledWith(
			{ userId: 1, freeFolderSlot: 1 },
			{
				unique: true,
				partialFilterExpression: { freeFolderSlot: { $exists: true } },
			}
		);
		expect(slotWritesBeforeIndex).toBe(0);
		// Another free user has the full limit of their own.
		await createPersonalCollection("someone-else", "Mine");
		expect(foldersOf("someone-else")).toHaveLength(1);
	});

	it("counts folders from a paid plan toward the limit and frees a slot on delete", async () => {
		for (let index = 0; index < 2; index++) {
			folders.push({ _id: newId(), userId: "downgraded", name: "Old" });
		}
		const results = await Promise.allSettled(
			Array.from({ length: 10 }, () =>
				createPersonalCollection("downgraded", "New")
			)
		);

		expect(settled(results)).toEqual({ fulfilled: 1, limited: 9 });
		expect(foldersOf("downgraded")).toHaveLength(QUOTAS.freeFolderMax);

		await deletePersonalCollection(
			"downgraded",
			foldersOf("downgraded")[0]._id
		);
		const refill = await Promise.allSettled(
			Array.from({ length: 10 }, () =>
				createPersonalCollection("downgraded", "Again")
			)
		);

		expect(settled(refill)).toEqual({ fulfilled: 1, limited: 9 });
		expect(foldersOf("downgraded")).toHaveLength(QUOTAS.freeFolderMax);
	});

	it("refuses a free user who is over the limit from a paid plan and keeps the folders", async () => {
		for (let index = 0; index < 8; index++) {
			folders.push({ _id: newId(), userId: "lapsed", name: "Old" });
		}

		await expect(
			createPersonalCollection("lapsed", "One more")
		).rejects.toBeInstanceOf(LibraryLimitError);
		expect(foldersOf("lapsed")).toHaveLength(8);
	});

	it("lets a free user file saves into their own folders only", async () => {
		const folder = await createPersonalCollection("free-user", "Mine");
		const foreign = await createPersonalCollection("other-free", "Theirs");
		const save = await createPersonalSave("free-user", {
			entryId: entry(),
			collectionIds: [folder._id],
		});

		expect(save.collectionIds).toEqual([folder._id]);
		await expect(
			createPersonalSave("free-user", {
				entryId: entry(),
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
		await expect(
			updatePersonalSave("free-user", save._id, {
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
	});

	it("leaves paid users without a folder limit and keeps their folders their own", async () => {
		paidUsers.add("paid");
		paidUsers.add("other-paid");
		for (let index = 0; index < 10; index++) {
			await createPersonalCollection("paid", `Extra ${index}`);
		}
		expect(foldersOf("paid")).toHaveLength(10);
		expect(
			foldersOf("paid").every((row) => row.freeFolderSlot === undefined)
		).toBe(true);
		const folder = await createPersonalCollection("paid", "Projects");
		const foreign = await createPersonalCollection("other-paid", "Theirs");
		const results = await Promise.all(
			Array.from({ length: 12 }, () =>
				createPersonalSave("paid", {
					entryId: entry(),
					collectionIds: [folder._id],
				})
			)
		);

		expect(results).toHaveLength(12);
		expect(results[0].collectionIds).toEqual([folder._id]);
		await expect(
			createPersonalSave("paid", {
				entryId: entry(),
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
		await expect(
			updatePersonalSave("paid", results[0]._id, {
				collectionIds: [foreign._id],
			})
		).rejects.toBeInstanceOf(LibraryLimitError);
	});

	it("leaves a folder that is deleted during the writes on no save", async () => {
		paidUsers.add("paid");
		const folder = await createPersonalCollection("paid", "Short lived");
		const existing = await createPersonalSave("paid", {
			entryId: entry(),
			collectionIds: [folder._id],
		});
		const [deleted] = await Promise.all([
			deletePersonalCollection("paid", folder._id),
			...Array.from({ length: 10 }, () =>
				createPersonalSave("paid", {
					entryId: entry(),
					collectionIds: [folder._id],
				}).catch(() => null)
			),
			updatePersonalSave("paid", existing._id, {
				collectionIds: [folder._id],
			}).catch(() => null),
		]);

		expect(deleted).not.toBeNull();
		expect(
			saves.filter((row) =>
				(row.collectionIds as string[]).includes(folder._id)
			)
		).toHaveLength(0);
	});

	it("scopes updates, deletes and folder deletes to the owner", async () => {
		paidUsers.add("owner");
		const folder = await createPersonalCollection("owner", "Mine");
		const save = await createPersonalSave("owner", {
			entryId: entry(),
			collectionIds: [folder._id],
		});

		expect(
			await updatePersonalSave("intruder", save._id, { note: "taken" })
		).toBeNull();
		expect(
			await deletePersonalSave("intruder", { saveId: save._id })
		).toBeNull();
		expect(
			await renamePersonalCollection("intruder", folder._id, "Taken")
		).toBeNull();
		expect(foldersOf("owner")[0].name).toBe("Mine");
		expect(
			await renamePersonalCollection("owner", folder._id, " Reading ")
		).toMatchObject({ _id: folder._id, name: "Reading" });
		expect(await deletePersonalCollection("intruder", folder._id)).toBeNull();
		expect(personalSaves("owner")[0]).toMatchObject({
			collectionIds: [folder._id],
		});
		expect(personalSaves("owner")[0].note).toBeUndefined();
		expect(foldersOf("owner")).toHaveLength(1);
	});
});
