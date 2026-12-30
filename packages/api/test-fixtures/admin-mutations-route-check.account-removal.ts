import { beforeEach, describe, expect, it } from "bun:test";
import { accountRemovalSteps } from "@updatenight/auth/account-removal-steps";
import {
	callAdmin,
	resetMocks,
} from "./admin-mutations-route-check.harness.ts";
import {
	authApi,
	authOperations,
	mailOwners,
	plans,
} from "./admin-mutations-route-check.models.ts";
import {
	orgMembers,
	responseDocument,
	state,
} from "./admin-mutations-route-check.store.ts";

// The routes that delete accounts: who may ask, what refuses before anything
// is touched, and what the admin reads when an account is still there.

const ADMIN = "route-test-admin";
const OVERDUE = { polarId: "polar-1", status: "past_due", tier: "pro" };
const BULK = "/users/bulk-delete";

const userIds = () => state.users.map(({ _id }) => _id);
const removeOne = (id: string) => callAdmin("admin", `/users/${id}`, "DELETE");
const removeMany = (ids: unknown) => callAdmin("admin", BULK, "POST", { ids });

function nothingAsked() {
	expect(authOperations).toEqual([]);
	expect(state.audit).toEqual([]);
}

beforeEach(resetMocks);

describe("deleting accounts as an admin", () => {
	it("is only for admins", async () => {
		for (const role of ["editor", undefined] as const) {
			const status = role ? 403 : 401;
			const one = await callAdmin(role, "/users/user-2", "DELETE");
			expect(one.status).toBe(status);
			const many = await callAdmin(role, BULK, "POST", { ids: ["user-2"] });
			expect(many.status).toBe(status);
		}
		expect(userIds()).toEqual(["user-1", "user-2"]);
		nothingAsked();
	});

	it("deletes the one account asked for and notes it", async () => {
		const response = await removeOne("user-2");
		expect(response.status).toBe(200);
		expect(await responseDocument(response)).toEqual({ ok: true });
		expect(userIds()).toEqual(["user-1"]);
		expect(authOperations).toEqual([
			{
				body: { userId: "user-2" },
				method: "removeUser",
				requestMarker: "forwarded",
			},
		]);
		expect(state.audit).toEqual([
			{ action: "user.delete", actorId: ADMIN, targetId: "user-2" },
		]);
	});

	it("refuses the admin's own account and one nobody has", async () => {
		state.users.push({ _id: ADMIN, role: "admin" });
		const own = await removeOne(ADMIN);
		expect(own.status).toBe(409);
		expect(await responseDocument(own)).toEqual({
			error: "You can not delete your own account here.",
		});
		const unknown = await removeOne("user-9");
		expect(unknown.status).toBe(404);
		expect(await responseDocument(unknown)).toEqual({
			error: "This account does not exist.",
		});
		nothingAsked();
	});

	it("refuses an admin with a mail address of the site", async () => {
		mailOwners.add("user-1");
		const response = await removeOne("user-1");
		expect(response.status).toBe(409);
		expect(String((await responseDocument(response)).error)).toContain(
			"Mail addresses"
		);
		nothingAsked();
	});

	it("refuses while a payment of the plan may still be tried", async () => {
		plans.set("user-2", OVERDUE);
		const response = await removeOne("user-2");
		expect(response.status).toBe(409);
		expect(String((await responseDocument(response)).error)).toContain(
			"overdue"
		);
		nothingAsked();
	});

	it("refuses the only owner of a team others are in", async () => {
		// A plan that can not end now is refused after the teams, so the words
		// about the team show that nothing of the plan was touched.
		plans.set("user-2", OVERDUE);
		const inTeam = (organizationId: string, userId: string, role: string) =>
			orgMembers.push({ organizationId, role, userId });
		inTeam("org-shared", "user-2", "admin,owner");
		inTeam("org-shared", "user-1", "member");
		const one = await removeOne("user-2");
		expect(one.status).toBe(409);
		const { error } = await responseDocument(one);
		expect(String(error)).toContain('a team with other members: "Night Shift"');
		expect(String(error)).toContain("make another member the owner");

		inTeam("org-second", "user-2", "owner");
		inTeam("org-second", "user-1", "admin");
		const two = await responseDocument(await removeOne("user-2"));
		expect(String(two.error)).toContain('"Night Shift", "Day Shift"');
		expect(userIds()).toEqual(["user-1", "user-2"]);
		nothingAsked();

		plans.clear();
		inTeam("org-shared", "user-1", "owner");
		inTeam("org-second", "user-1", "owner");
		expect((await removeOne("user-2")).status).toBe(200);
	});

	it("says to try again after a failure, and a second try finishes", async () => {
		authApi.removeUser.mockImplementationOnce(() =>
			Promise.reject(new Error("secret detail"))
		);
		const failed = await removeOne("user-2");
		expect(failed.status).toBe(500);
		const { error } = await responseDocument(failed);
		expect(String(error)).toContain("Try again");
		expect(String(error)).not.toContain("secret detail");
		expect(userIds()).toContain("user-2");
		expect(state.audit).toEqual([]);

		expect((await removeOne("user-2")).status).toBe(200);
		expect(userIds()).toEqual(["user-1"]);
	});

	it("deletes the others of a bulk delete and names those that are left", async () => {
		state.users.push({ _id: "user-3", name: "Cleo", role: "user" });
		plans.set("user-3", OVERDUE);
		const response = await removeMany(["user-3", "user-2", "user-2"]);
		expect(response.status).toBe(409);
		const { error, failed } = await responseDocument(response);
		expect(String(error)).toStartWith("1 of 2 accounts are not deleted. Cleo:");
		expect(failed).toEqual([
			{ error: expect.stringContaining("overdue"), id: "user-3" },
		]);
		expect(userIds()).toEqual(["user-1", "user-3"]);
		expect(state.audit).toHaveLength(1);
	});

	it("hands the auth server what it can not do itself", () => {
		const { endPlan, removeLinked } = accountRemovalSteps();
		expect(endPlan).toBeFunction();
		expect(removeLinked).toBeFunction();
	});

	it("takes 1 to 100 real ids in one request", async () => {
		const tooMany = Array.from({ length: 101 }, (_, index) => `user-${index}`);
		for (const ids of [[], [""], [null], "user-2", undefined, tooMany]) {
			expect((await removeMany(ids)).status).toBe(400);
		}
		expect(userIds()).toEqual(["user-1", "user-2"]);
		nothingAsked();
	});
});
