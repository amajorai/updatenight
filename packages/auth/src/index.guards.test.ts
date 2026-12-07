import { describe, expect, it } from "bun:test";
import {
	getSession,
	refusal,
	request,
	requireRole,
	requireUser,
	stubs,
} from "./index.fixtures.ts";

// The request guards of the auth package: requireUser and requireRole.
// The stubs are in index.fixtures.ts.

describe("requireUser", () => {
	it("refuses a request without a session with 401", async () => {
		stubs.currentSession = null;
		expect((await refusal(requireUser(request()))).status).toBe(401);

		stubs.currentSession = { user: null };
		expect((await refusal(requireUser(request()))).status).toBe(401);
	});

	it("returns the user of the session the request's headers belong to", async () => {
		stubs.currentSession = { user: { id: "user-1", role: "user" } };
		const incoming = request();

		expect(await requireUser(incoming)).toMatchObject({
			id: "user-1",
			role: "user",
		});
		expect(getSession.mock.calls[0]?.[0].headers.get("cookie")).toBe(
			"session=opaque"
		);
	});
});

describe("requireRole", () => {
	it("refuses a request without a session with 401, whatever role is asked", async () => {
		for (const role of ["user", "editor", "admin"] as const) {
			expect((await refusal(requireRole(request(), role))).status).toBe(401);
		}
	});

	it("orders the roles user, editor, admin and refuses a lower one with 403", async () => {
		const allowed = {
			user: ["user", "editor", "admin"],
			editor: ["editor", "admin"],
			admin: ["admin"],
		} as const;
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const held of ["user", "editor", "admin"] as const) {
				stubs.currentSession = { user: { id: "user-1", role: held } };
				const guarded = requireRole(request(), needed);
				if ((allowed[needed] as readonly string[]).includes(held)) {
					expect(await guarded).toMatchObject({ id: "user-1", role: held });
				} else {
					expect((await refusal(guarded)).status).toBe(403);
				}
			}
		}
	});

	it("treats an account without a stored role as a user", async () => {
		stubs.currentSession = { user: { id: "user-1" } };

		expect(await requireRole(request(), "user")).toMatchObject({
			id: "user-1",
		});
		expect((await refusal(requireRole(request(), "editor"))).status).toBe(403);
		expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
	});

	it("treats a stored role of null as no stored role", async () => {
		stubs.currentSession = { user: { id: "user-1", role: null } };

		expect(await requireRole(request(), "user")).toMatchObject({
			id: "user-1",
		});
		expect((await refusal(requireRole(request(), "editor"))).status).toBe(403);
		expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
	});

	// A stored role this code does not know has no rank. It used to pass every
	// check, because `undefined < rank` is false (found by tests-auth).
	it("refuses a stored role it does not know", async () => {
		for (const role of ["owner", "superadmin", "ADMIN", "", "__proto__"]) {
			stubs.currentSession = { user: { id: "user-1", role } };
			expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
		}
	});

	it("refuses a stored role it does not know for every role asked, the user role too", async () => {
		const unknownRoles = [
			"owner",
			"ADMIN",
			"Admin",
			" admin",
			"admin ",
			"admin,user",
			"",
			"0",
			"2",
		];
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of unknownRoles) {
				stubs.currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses a stored role that is named like a member of every object", async () => {
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of [
				"__proto__",
				"constructor",
				"hasOwnProperty",
				"toString",
				"valueOf",
			]) {
				stubs.currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses a stored role that is not text, even one that reads like admin", async () => {
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of [2, 0, true, false, ["admin"], { admin: true }]) {
				stubs.currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses everybody when the role asked for is not one it knows", async () => {
		for (const held of ["user", "editor", "admin", undefined]) {
			for (const needed of ["owner", "ADMIN", "", "constructor"]) {
				stubs.currentSession = { user: { id: "user-1", role: held } };

				expect(
					(await refusal(requireRole(request(), needed as "admin"))).status
				).toBe(403);
			}
		}
	});
});
