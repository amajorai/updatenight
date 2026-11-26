import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { QUOTAS } from "@updatenight/config";
import type { Context, Next } from "hono";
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
const createCollection = mock(async (value: Record<string, unknown>) => value);
const deleteCollection = mock(async () => ({ _id: collectionId }));
const updateSaves = mock(async () => ({ modifiedCount: 1 }));
const findSubscription = mock((_filter: Record<string, unknown>) => ({
	lean: async () => currentSubscription,
}));

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
}));
mock.module("@updatenight/db", () => ({
	// lib/quota.ts imports the raw client; the library tier lookup never uses it.
	client: {},
	Collection: {
		create: createCollection,
		findOneAndDelete: deleteCollection,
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
	currentSubscription = null;
	updatedSave = { _id: saveId };
	countSaves.mockClear();
	findExistingSave.mockClear();
	createSave.mockClear();
	findAndUpdateSave.mockClear();
	findAndDeleteSave.mockClear();
	createCollection.mockClear();
	deleteCollection.mockClear();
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
	it("creates a saved entry for the signed-in user under the free save limit", async () => {
		saveCount = QUOTAS.freeSaveMax - 1;
		const response = await postJson("/saves", {
			entryId,
			tags: ["agents"],
			note: "Useful",
		});

		expect(response.status).toBe(201);
		expect(countSaves).toHaveBeenCalledWith({
			userId: "library-user",
			organizationId: null,
		});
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

	it("blocks another save at the free account limit", async () => {
		saveCount = QUOTAS.freeSaveMax;
		const response = await postJson("/saves", { entryId });

		expect(response.status).toBe(402);
		expect(await response.json()).toEqual({
			error: "Save limit reached",
			upgrade: true,
		});
		expect(createSave).not.toHaveBeenCalled();
	});

	it("requires authentication before reading or changing saved entries", async () => {
		currentUser = null;
		const response = await postJson("/saves", { entryId });

		expect(response.status).toBe(401);
		expect(countSaves).not.toHaveBeenCalled();
		expect(createSave).not.toHaveBeenCalled();
	});

	it("allows paid users to create a named collection", async () => {
		currentSubscription = { status: "active", tier: "pro" };
		const response = await postJson("/collections", { name: "  Research  " });

		expect(response.status).toBe(201);
		expect(findSubscription).toHaveBeenCalledWith({ userId: "library-user" });
		expect(createCollection).toHaveBeenCalledWith({
			userId: "library-user",
			name: "Research",
		});
	});

	it("treats a subscription whose period has ended as free, like chat and search do", async () => {
		currentSubscription = {
			currentPeriodEnd: new Date(Date.now() - 60_000),
			status: "active",
			tier: "pro",
		};
		const folder = await postJson("/collections", { name: "Research" });

		expect(folder.status).toBe(402);
		expect(createCollection).not.toHaveBeenCalled();

		saveCount = QUOTAS.freeSaveMax;
		const save = await postJson("/saves", { entryId });

		expect(save.status).toBe(402);
		expect(createSave).not.toHaveBeenCalled();

		currentSubscription = { status: "canceled", tier: "pro" };
		const canceled = await postJson("/collections", { name: "Research" });

		expect(canceled.status).toBe(402);
	});

	it("keeps collection creation behind the paid plan gate", async () => {
		const response = await postJson("/collections", { name: "Research" });

		expect(response.status).toBe(402);
		expect(createCollection).not.toHaveBeenCalled();
	});

	it("does not let free users assign saves to paid collections", async () => {
		const response = await library.request(`/saves/${saveId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tags: ["agents"],
				collectionIds: [collectionId],
			}),
		});

		expect(response.status).toBe(200);
		expect(findAndUpdateSave).toHaveBeenCalledWith(
			{ _id: saveId, userId: "library-user", organizationId: null },
			{ tags: ["agents"], collectionIds: undefined },
			{ new: true, session: transaction }
		);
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
