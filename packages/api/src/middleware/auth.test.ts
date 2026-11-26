import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

import { requireRoleMiddleware } from "./guards.ts";

function appForRole(role: string | undefined) {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set(
			"user",
			role === undefined
				? null
				: { id: "user-1", email: "builder@example.com", role }
		);
		await next();
	});
	app.get("/admin", requireRoleMiddleware("admin"), (c) =>
		c.json({ allowed: true })
	);
	return app;
}

describe("role authorization", () => {
	it("rejects unknown stored roles instead of treating them as admins", async () => {
		const response = await appForRole("owner").request("/admin");

		expect(response.status).toBe(403);
	});

	it("allows admins while denying users and editors from admin routes", async () => {
		const adminResponse = await appForRole("admin").request("/admin");
		const userResponse = await appForRole("user").request("/admin");
		const editorResponse = await appForRole("editor").request("/admin");

		expect(adminResponse.status).toBe(200);
		expect(userResponse.status).toBe(403);
		expect(editorResponse.status).toBe(403);
	});
});
