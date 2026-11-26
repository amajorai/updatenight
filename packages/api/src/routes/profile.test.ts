import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

let currentUser: AppEnv["Variables"]["user"] = {
	id: "profile-user",
	email: "user@example.test",
};
let updatedUser: Record<string, unknown> | null = {
	_id: "profile-user",
	name: "Ada",
};
let selectedFields: string | undefined;

const updateQuery = {
	select(fields: string) {
		selectedFields = fields;
		return updateQuery;
	},
	lean() {
		return updatedUser;
	},
};
const findByIdAndUpdate = mock(() => updateQuery);

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
}));
mock.module("@updatenight/db", () => ({ User: { findByIdAndUpdate } }));
const { profile } = await import("./profile.ts");

beforeEach(() => {
	currentUser = { id: "profile-user", email: "user@example.test" };
	updatedUser = { _id: "profile-user", name: "Ada" };
	selectedFields = undefined;
	findByIdAndUpdate.mockClear();
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("profile settings route", () => {
	it("updates the signed-in user's display name and omits password fields", async () => {
		const response = await profile.request("/", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "Ada Lovelace" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(updatedUser);
		expect(findByIdAndUpdate).toHaveBeenCalledWith(
			"profile-user",
			{ name: "Ada Lovelace" },
			{ new: true }
		);
		expect(selectedFields).toBe("-password");
	});

	it("rejects invalid names before changing the account", async () => {
		const response = await profile.request("/", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "" }),
		});

		expect(response.status).toBe(400);
		expect(findByIdAndUpdate).not.toHaveBeenCalled();
	});

	it("requires a signed-in account before updating its profile", async () => {
		currentUser = null;
		const response = await profile.request("/", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "Ada Lovelace" }),
		});

		expect(response.status).toBe(401);
		expect(findByIdAndUpdate).not.toHaveBeenCalled();
	});

	it("returns not found when the account no longer exists", async () => {
		updatedUser = null;
		const response = await profile.request("/", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "Ada Lovelace" }),
		});

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: "Not found" });
	});
});
