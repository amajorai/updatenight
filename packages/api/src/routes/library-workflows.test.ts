import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { QUOTAS } from "@updatenight/config";
import { signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

let currentUser: AppEnv["Variables"]["user"] = {
	id: "library-user",
	email: "library@example.test",
};
// Personal-library ids must be 24-character hex ObjectIds.
const entryId = "a".repeat(24);
const saveId = "b".repeat(24);
const collectionId = "c".repeat(24);
let saveCount = 0;
// Folders the signed-in user owns, as far as the ownership check sees them.
let ownedFolders = 0;
// Slots of the free folder limit that are already taken.
let takenFolderSlots = new Set<number>();
let currentSubscription: {
	currentPeriodEnd?: Date;
	status: string;
	tier: string;
} | null = null;
let updatedSave: Record<string, unknown> | null = { _id: saveId };

// Writes run inside a per-user Mongo transaction; this session runs the
// callback inline so the tests can assert on the scoped queries.
const transaction = {
	endSession: mock(async () => undefined),
	withTransaction: <T>(operation: () => Promise<T>) => operation(),
};
const lockWrites = mock(async () => ({ modifiedCount: 1 }));
const connectMongo = mock(async () => ({
	connection: {
		getClient: () => ({
			db: () => ({ collection: () => ({ updateOne: lockWrites }) }),
		}),
	},
	startSession: async () => transaction,
}));
const countSaves = mock((_filter: Record<string, unknown>) => ({
	session: async () => saveCount,
}));
const findExistingSave = mock((_filter: Record<string, unknown>) => ({
	session: async () => null,
}));
const createSave = mock(
	async (values: Record<string, unknown>[], _options: unknown) => values
);
const findAndUpdateSave = mock(async () => updatedSave);
const findAndDeleteSave = mock(async () => ({ _id: saveId }));
const createCollection = mock((value: Record<string, unknown>) => {
	const slot = value.freeFolderSlot as number | undefined;
	if (slot !== undefined) {
		if (takenFolderSlots.has(slot)) {
			return Promise.reject(
				Object.assign(new Error("E11000 duplicate key error"), {
					code: 11_000,
					keyPattern: { userId: 1, freeFolderSlot: 1 },
				})
			);
		}
		takenFolderSlots.add(slot);
	}
	return Promise.resolve(value);
});
const countFolders = mock((_filter: Record<string, unknown>) => ({
	session: async () => ownedFolders,
}));
const findUnslottedFolders = mock((_filter: Record<string, unknown>) => ({
	sort: () => ({ limit: () => ({ lean: async () => [] }) }),
}));
const buildFolderIndex = mock(async () => "userId_1_freeFolderSlot_1");
const deleteCollection = mock(async () => ({ _id: collectionId }));
let renamedFolder: Record<string, unknown> | null = null;
const renameCollection = mock(async () => renamedFolder);
const updateSaves = mock(async () => ({ modifiedCount: 1 }));
const findSubscription = mock((_filter: Record<string, unknown>) => ({
	lean: async () => currentSubscription,
}));

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("@updatenight/db", () => ({
	// lib/quota.ts imports the raw client; the library tier lookup never uses it.
	client: {},
	Collection: {
		collection: { createIndex: buildFolderIndex },
		countDocuments: countFolders,
		create: createCollection,
		find: findUnslottedFolders,
		findOneAndDelete: deleteCollection,
		findOneAndUpdate: renameCollection,
		schema: {
			indexes: () => [
				[
					{ userId: 1, freeFolderSlot: 1 },
					{
						unique: true,
						partialFilterExpression: { freeFolderSlot: { $exists: true } },
					},
				],
			],
		},
	},
	connectMongo,
	Save: {
		countDocuments: countSaves,
		create: createSave,
		findOne: findExistingSave,
		findOneAndDelete: findAndDeleteSave,
		findOneAndUpdate: findAndUpdateSave,
		updateMany: updateSaves,
	},
	Subscription: { findOne: findSubscription },
}));

const { library } = await import("./library.ts");

beforeEach(() => {
	currentUser = { id: "library-user", email: "library@example.test" };
	saveCount = 0;
	ownedFolders = 0;
	takenFolderSlots = new Set();
	currentSubscription = null;
	updatedSave = { _id: saveId };
	countSaves.mockClear();
	findExistingSave.mockClear();
	createSave.mockClear();
	findAndUpdateSave.mockClear();
	findAndDeleteSave.mockClear();
	createCollection.mockClear();
	countFolders.mockClear();
	deleteCollection.mockClear();
	renamedFolder = { _id: collectionId, name: "Reading" };
	renameCollection.mockClear();
	updateSaves.mockClear();
	findSubscription.mockClear();
});

afterEach(() => {
	mock.clearAllMocks();
});

function postJson(path: string, value: unknown): Response | Promise<Response> {
	return library.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(value),
	});
}

describe("personal Library workflows", () => {
	it("creates a saved entry for the signed-in user", async () => {
		const response = await postJson("/saves", {
			entryId,
			tags: ["agents"],
			note: "Useful",
		});

		expect(response.status).toBe(201);
		expect(createSave).toHaveBeenCalledWith(
			[
				{
					userId: "library-user",
					entryId,
					tags: ["agents"],
					note: "Useful",
					collectionIds: [],
					organizationId: null,
				},
			],
			{ session: transaction }
		);
	});

	it("has no save cap on the free plan", async () => {
		// However many saves the account holds, the next one is written and
		// nothing counts them.
		saveCount = 100_000;
		const response = await postJson("/saves", { entryId });

		expect(response.status).toBe(201);
		expect(countSaves).not.toHaveBeenCalled();
		expect(findSubscription).not.toHaveBeenCalled();
		expect(createSave).toHaveBeenCalledTimes(1);
	});

	it("requires authentication before reading or changing saved entries", async () => {
		currentUser = null;
		const response = await postJson("/saves", { entryId });

		expect(response.status).toBe(401);
		expect(countSaves).not.toHaveBeenCalled();
		expect(createSave).not.toHaveBeenCalled();
	});

	it("allows paid users to create a named collection without a slot", async () => {
		currentSubscription = { status: "active", tier: "pro" };
		takenFolderSlots = new Set([0, 1, 2]);
		const response = await postJson("/collections", { name: "  Research  " });

		expect(response.status).toBe(201);
		expect(findSubscription).toHaveBeenCalledWith({ userId: "library-user" });
		expect(createCollection).toHaveBeenCalledWith({
			userId: "library-user",
			name: "Research",
		});
	});

	it("lets a free account create folders up to the limit", async () => {
		for (let index = 0; index < QUOTAS.freeFolderMax; index++) {
			const response = await postJson("/collections", { name: "Research" });
			expect(response.status).toBe(201);
			const body = (await response.json()) as Record<string, unknown>;
			expect(body.name).toBe("Research");
		}

		expect([...takenFolderSlots].sort()).toEqual([0, 1, 2]);
		expect(createCollection).toHaveBeenLastCalledWith({
			userId: "library-user",
			name: "Research",
			freeFolderSlot: 2,
		});
	});

	it("answers 402 with the upgrade flag at the free folder limit", async () => {
		takenFolderSlots = new Set([0, 1, 2]);
		const response = await postJson("/collections", { name: "One more" });

		expect(response.status).toBe(402);
		expect(await response.json()).toEqual({
			error: "Folder limit reached",
			upgrade: true,
		});
		expect(takenFolderSlots.size).toBe(QUOTAS.freeFolderMax);
	});

	it("treats a subscription whose period has ended as free, like chat and search do", async () => {
		takenFolderSlots = new Set([0, 1, 2]);
		currentSubscription = {
			currentPeriodEnd: new Date(Date.now() - 60_000),
			status: "active",
			tier: "pro",
		};
		const folder = await postJson("/collections", { name: "Research" });

		expect(folder.status).toBe(402);

		currentSubscription = { status: "canceled", tier: "pro" };
		const canceled = await postJson("/collections", { name: "Research" });

		expect(canceled.status).toBe(402);

		currentSubscription = { status: "active", tier: "enterprise" };
		const unknown = await postJson("/collections", { name: "Research" });

		expect(unknown.status).toBe(402);
		expect(takenFolderSlots.size).toBe(QUOTAS.freeFolderMax);
	});

	it("lets free users file a save into a folder of their own", async () => {
		ownedFolders = 1;
		const response = await library.request(`/saves/${saveId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tags: ["agents"],
				collectionIds: [collectionId],
			}),
		});

		expect(response.status).toBe(200);
		expect(countFolders).toHaveBeenCalledWith({
			_id: { $in: [collectionId] },
			userId: "library-user",
		});
		expect(findAndUpdateSave).toHaveBeenCalledWith(
			{ _id: saveId, userId: "library-user", organizationId: null },
			{ tags: ["agents"], collectionIds: [collectionId] },
			{ new: true, session: transaction }
		);
	});

	it("refuses a folder that is not the caller's, on create and on update", async () => {
		ownedFolders = 0;
		const created = await postJson("/saves", {
			entryId,
			collectionIds: [collectionId],
		});
		const updated = await library.request(`/saves/${saveId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ collectionIds: [collectionId] }),
		});

		expect(created.status).toBe(403);
		expect(await created.json()).toEqual({ error: "Collection not found" });
		expect(updated.status).toBe(403);
		expect(createSave).not.toHaveBeenCalled();
		expect(findAndUpdateSave).not.toHaveBeenCalled();
	});

	it("scopes updates and deletes to the signed-in user's own save", async () => {
		const update = await library.request(`/saves/${saveId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Keep this" }),
		});
		const deleted = await library.request(`/saves/${saveId}`, {
			method: "DELETE",
		});

		expect(update.status).toBe(200);
		expect(deleted.status).toBe(200);
		expect(findAndUpdateSave).toHaveBeenCalledWith(
			{ _id: saveId, userId: "library-user", organizationId: null },
			{ note: "Keep this" },
			{ new: true, session: transaction }
		);
		expect(findAndDeleteSave).toHaveBeenCalledWith(
			{ _id: saveId, userId: "library-user", organizationId: null },
			{ session: transaction }
		);
	});

	it("answers 400 for an id that is not one, before any write", async () => {
		const update = await library.request("/saves/abc", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Keep this" }),
		});
		expect(update.status).toBe(400);
		for (const path of [
			"/saves/abc",
			"/saves/by-entry/abc",
			"/collections/abc",
		]) {
			const response = await library.request(path, { method: "DELETE" });
			expect(response.status).toBe(400);
		}

		expect(findAndUpdateSave).not.toHaveBeenCalled();
		expect(findAndDeleteSave).not.toHaveBeenCalled();
		expect(deleteCollection).not.toHaveBeenCalled();
	});

	const rename = (id: string, name: unknown) =>
		library.request(`/collections/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name }),
		});

	it("renames a folder of the signed-in user only", async () => {
		const own = await rename(collectionId, "  Reading ");
		expect(own.status).toBe(200);
		expect(await own.json()).toEqual(renamedFolder);
		expect(renameCollection).toHaveBeenCalledWith(
			{ _id: collectionId, userId: "library-user" },
			{ $set: { name: "Reading" } },
			{ new: true }
		);

		renamedFolder = null;
		const foreign = await rename(collectionId, "Mine now");
		expect(foreign.status).toBe(404);
	});

	it("refuses a new folder name that is empty or too long, before any write", async () => {
		for (const name of ["   ", "x".repeat(101), 7]) {
			expect((await rename(collectionId, name)).status).toBe(400);
		}
		expect((await rename("abc", "Reading")).status).toBe(400);
		expect(renameCollection).not.toHaveBeenCalled();
	});

	it("answers 400 for a folder name of only spaces", async () => {
		const response = await postJson("/collections", { name: "   " });

		expect(response.status).toBe(400);
		expect(createCollection).not.toHaveBeenCalled();
	});

	it("stays in the transaction on a deployment that has one, whatever a write fails with", async () => {
		const first = await postJson("/saves", { entryId });
		expect(first.status).toBe(201);
		createSave.mockClear();

		const inline = transaction.withTransaction;
		for (const failure of [
			Object.assign(new Error("WriteConflict"), { code: 112 }),
			Object.assign(
				new Error(
					"Transaction numbers are only allowed on a replica set member or mongos"
				),
				{ code: 20 }
			),
		]) {
			transaction.withTransaction = () => Promise.reject(failure);
			try {
				const response = await postJson("/saves", { entryId });
				expect(response.status).toBe(500);
			} finally {
				transaction.withTransaction = inline;
			}
		}
		// No write ran outside the transaction after the failures.
		expect(createSave).not.toHaveBeenCalled();

		const response = await postJson("/saves", { entryId });
		expect(response.status).toBe(201);
		expect(createSave).toHaveBeenCalledWith(expect.any(Array), {
			session: transaction,
		});
	});
});
