import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { Hono } from "hono";
import { cronPost } from "../../test-fixtures/cron-requests.ts";
import type { AppEnv } from "../types.ts";

// The numbers are checked against a real database in
// lib/domain-rating/store.integration.test.ts; here they are a stub.
const domainRatingOverview = mock(async () => ({ stub: true }));
mock.module("../lib/domain-rating/store.ts", () => ({
	domainRatingOverview,
	ratingStore: {},
}));

const { adminDomainRating } = await import("./admin-domain-rating.ts");
const { cron } = await import("./cron.ts");

const original = savedEnv("CRON_SECRET", "OPEN_PAGE_RANK_API_KEY");
const SECRET = "cron-fixture-key";

// The real API sets the user from the session; here a header picks the role.
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set("user", role ? { id: "u1", email: "staff@example.com", role } : null);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/domain-rating", adminDomainRating);

const get = (role?: string) =>
	app.request("/domain-rating", {
		headers: role === undefined ? {} : { "x-test-role": role },
	});

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	delete process.env.OPEN_PAGE_RANK_API_KEY;
	domainRatingOverview.mockClear();
});

afterAll(original.restore);

describe("GET /api/admin/domain-rating", () => {
	it("refuses a visitor and every account that is not staff", async () => {
		expect((await get()).status).toBe(401);
		for (const role of ["user", "editor"]) {
			expect((await get(role)).status).toBe(403);
		}
		expect(domainRatingOverview).not.toHaveBeenCalled();
	});

	it("answers staff, and is never kept", async () => {
		const response = await get("admin");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(await response.json()).toEqual({ stub: true });
	});
});

describe("POST /api/cron/domain-rating", () => {
	it("runs only with the cron credential", async () => {
		expect((await cronPost(cron, "/domain-rating")).status).toBe(401);
	});

	it("does nothing on a server without the key", async () => {
		const response = await cronPost(cron, "/domain-rating", SECRET);
		expect(await response.json()).toEqual({ enabled: false, ok: true });
	});
});
