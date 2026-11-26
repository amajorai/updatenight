import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { QUOTAS } from "@updatenight/config";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

let currentUser: AppEnv["Variables"]["user"] = {
	id: "library-user",
	email: "library@example.test",
};
let saveCount = 0;
let currentSubscription: { status: string; tier: string } | null = null;
let updatedSave: Record<string, unknown> | null = { _id: "save-1" };

const countSaves = mock(async () => saveCount);
const createSave = mock(async (value: Record<string, unknown>) => value);
const findAndUpdateSave = mock(async () => updatedSave);
const findAndDeleteSave = mock(async () => ({ _id: "save-1" }));
const createCollection = mock(async (value: Record<string, unknown>) => value);
const deleteCollection = mock(async () => ({ _id: "collection-1" }));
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
	Collection: {
		create: createCollection,
		findOneAndDelete: deleteCollection,
	},
	Save: {
		countDocuments: countSaves,
		create: createSave,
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
	updatedSave = { _id: "save-1" };
	countSaves.mockClear();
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
			entryId: "entry-1",
			tags: ["agents"],
			note: "Useful",
		});

		expect(response.status).toBe(201);
		expect(countSaves).toHaveBeenCalledWith({ userId: "library-user" });
		expect(createSave).toHaveBeenCalledWith({
			userId: "library-user",
			entryId: "entry-1",
			tags: ["agents"],
			note: "Useful",
			collectionIds: [],
		});
	});

	it("blocks another save at the free account limit", async () => {
		saveCount = QUOTAS.freeSaveMax;
		const response = await postJson("/saves", { entryId: "entry-next" });

		expect(response.status).toBe(402);
		expect(await response.json()).toEqual({
			error: "Save limit reached",
			upgrade: true,
		});
		expect(createSave).not.toHaveBeenCalled();
	});

	it("requires authentication before reading or changing saved entries", async () => {
		currentUser = null;
		const response = await postJson("/saves", { entryId: "entry-1" });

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

	it("keeps collection creation behind the paid plan gate", async () => {
		const response = await postJson("/collections", { name: "Research" });

		expect(response.status).toBe(402);
		expect(createCollection).not.toHaveBeenCalled();
	});

	it("does not let free users assign saves to paid collections", async () => {
		const response = await library.request("/saves/save-1", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				tags: ["agents"],
				collectionIds: ["collection-1"],
			}),
		});

		expect(response.status).toBe(200);
		expect(findAndUpdateSave).toHaveBeenCalledWith(
			{ _id: "save-1", userId: "library-user" },
			{ tags: ["agents"], collectionIds: undefined },
			{ new: true }
		);
	});

	it("scopes updates and deletes to the signed-in user's own save", async () => {
		const update = await library.request("/saves/save-1", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Keep this" }),
		});
		const deleted = await library.request("/saves/save-1", {
			method: "DELETE",
		});

		expect(update.status).toBe(200);
		expect(deleted.status).toBe(200);
		expect(findAndUpdateSave).toHaveBeenCalledWith(
			{ _id: "save-1", userId: "library-user" },
			{ note: "Keep this" },
			{ new: true }
		);
		expect(findAndDeleteSave).toHaveBeenCalledWith({
			_id: "save-1",
			userId: "library-user",
		});
	});
});
