import { describe, expect, it } from "bun:test";
import type { Role } from "@updatenight/types";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

import { requireRoleMiddleware } from "./guards.ts";

// The stored role is whatever the database holds, so not only text.
function appWithUser(user: Record<string, unknown> | null, needed: Role) {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", user as AppEnv["Variables"]["user"]);
		c.set("twoStepCheck", async () => null);
		await next();
	});
	app.get("/guarded", requireRoleMiddleware(needed), (c) =>
		c.json({ allowed: true })
	);
	return app;
}

function appForRole(role: unknown, needed: Role = "admin") {
	return appWithUser(
		role === undefined
			? null
			: { id: "user-1", email: "builder@example.com", role },
		needed
	);
}

const ROLES = ["user", "editor", "admin"] as const;

describe("role authorization", () => {
	it("rejects unknown stored roles instead of treating them as admins", async () => {
		const response = await appForRole("owner").request("/guarded");

		expect(response.status).toBe(403);
	});

	it("allows admins while denying users and editors from admin routes", async () => {
		const adminResponse = await appForRole("admin").request("/guarded");
		const userResponse = await appForRole("user").request("/guarded");
		const editorResponse = await appForRole("editor").request("/guarded");

		expect(adminResponse.status).toBe(200);
		expect(userResponse.status).toBe(403);
		expect(editorResponse.status).toBe(403);
	});

	it("orders the roles user, editor, admin for every role asked", async () => {
		for (const needed of ROLES) {
			for (const held of ROLES) {
				const response = await appForRole(held, needed).request("/guarded");

				expect(response.status).toBe(
					ROLES.indexOf(held) >= ROLES.indexOf(needed) ? 200 : 403
				);
			}
		}
	});

	it("treats an account without a stored role, or a role of null, as a user", async () => {
		const user = { id: "user-1", email: "builder@example.com" };
		for (const stored of [user, { ...user, role: null }]) {
			const status = async (needed: Role) =>
				(await appWithUser(stored, needed).request("/guarded")).status;

			expect(await status("user")).toBe(200);
			expect(await status("editor")).toBe(403);
			expect(await status("admin")).toBe(403);
		}
	});

	it("refuses a request without a user with 401", async () => {
		expect((await appForRole(undefined).request("/guarded")).status).toBe(401);
	});

	// The ranks used to live in a plain object, so a stored role named like a
	// member of every object got a function or an object as rank, and the
	// comparison with a number let it through every role check, admin too.
	it("refuses a stored role that is named like a member of every object", async () => {
		for (const needed of ROLES) {
			for (const role of [
				"__proto__",
				"constructor",
				"hasOwnProperty",
				"isPrototypeOf",
				"propertyIsEnumerable",
				"toLocaleString",
				"toString",
				"valueOf",
			]) {
				const response = await appForRole(role, needed).request("/guarded");

				expect(response.status).toBe(403);
				expect(await response.json()).toEqual({ error: "Forbidden" });
			}
		}
	});

	it("refuses a stored role it does not know for every role asked, the user role too", async () => {
		for (const needed of ROLES) {
			for (const role of [
				"owner",
				"ADMIN",
				" admin",
				"admin,user",
				"",
				"0",
				"2",
				2,
				true,
				["admin"],
				{ admin: true },
			]) {
				const response = await appForRole(role, needed).request("/guarded");

				expect(response.status).toBe(403);
			}
		}
	});

	it("refuses everybody when the role asked for is not one it knows", async () => {
		for (const held of ROLES) {
			for (const needed of ["owner", "ADMIN", "", "constructor", "__proto__"]) {
				const response = await appForRole(held, needed as Role).request(
					"/guarded"
				);

				expect(response.status).toBe(403);
			}
		}
	});
});
