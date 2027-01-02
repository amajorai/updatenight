import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// The numbers themselves are checked against a real database in
// lib/view-stats.integration.test.ts; here the stats are a stub that says
// which range it was asked for.
let asked: number[] = [];
mock.module("../lib/view-stats.ts", () => ({
	viewStats: (days: number) => {
		asked.push(days);
		return Promise.resolve({ days, stub: true });
	},
}));
mock.module("../lib/signup-stats.ts", () => ({
	signUpStats: (days: number) => Promise.resolve({ total: days }),
}));

const { adminStats } = await import("./admin-stats.ts");

// The real API sets the user from the session; here a header picks the role.
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set("user", role ? { id: "u1", email: "staff@example.com", role } : null);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/", adminStats);

function get(path: string, role?: string) {
	return app.request(path, {
		headers: role === undefined ? {} : { "x-test-role": role },
	});
}

beforeEach(() => {
	asked = [];
});

describe("GET /api/admin/stats", () => {
	it("refuses a visitor and every account that is not staff", async () => {
		expect((await get("/stats")).status).toBe(401);
		for (const role of ["user", "editor", "constructor"]) {
			const response = await get("/stats?days=30", role);
			expect(response.status).toBe(403);
		}
		expect(asked).toEqual([]);
	});

	it("answers staff with the range asked for, 7 days by default", async () => {
		for (const [query, days] of [
			["", 7],
			["?days=7", 7],
			["?days=30", 30],
			["?days=90", 90],
		] as const) {
			const response = await get(`/stats${query}`, "admin");
			expect(response.status).toBe(200);
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			expect(await response.json()).toEqual({
				days,
				signUps: { total: days },
				stub: true,
			});
		}
		expect(asked).toEqual([7, 7, 30, 90]);
	});

	it("takes no other range", async () => {
		for (const days of ["1", "14", "365", "abc", "-7"]) {
			const response = await get(`/stats?days=${days}`, "admin");
			expect(response.status).toBe(400);
		}
		expect(asked).toEqual([]);
	});
});
