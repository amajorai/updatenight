import { expect, mock, test } from "bun:test";
import { Hono } from "hono";

mock.module("@updatenight/auth", () => ({ auth: {} }));
const allowEveryone = () => ({
	requireRoleMiddleware: () => async (_: unknown, next: () => Promise<void>) =>
		next(),
	requireUserMiddleware: () => async (_: unknown, next: () => Promise<void>) =>
		next(),
});
// The guards live in guards.ts and are re-exported from auth.ts.
mock.module("../middleware/auth.ts", allowEveryone);
mock.module("../middleware/guards.ts", allowEveryone);
let role: string | null = null;
mock.module("./organizations.ts", () => ({
	assertOrgMember: async () => (role ? { role } : null),
}));
const claim = {
	_id: "test",
	brandId: "brand",
	orgId: "org",
	userId: "user",
	status: "pending",
};
let owned = false;
let writes = 0;
mock.module("@updatenight/db", () => ({
	BrandClaim: {
		findById: async () => claim,
		findOneAndUpdate: () => {
			writes++;
			claim.status = "approved";
			return claim;
		},
	},
	Brand: {
		findOneAndUpdate: (filter: Record<string, unknown>) => {
			expect(filter).toEqual({ _id: "brand", orgId: null });
			if (owned) {
				return null;
			}
			owned = true;
			writes++;
			return { orgId: "org" };
		},
	},
}));
const { admin } = await import("./admin");
const app = new Hono().route("/admin", admin);
const approve = () =>
	app.request("/admin/brand-claims/test/approve", { method: "POST" });
test("historical, rejected, revoked and already-owned claims cannot transfer a publisher; valid pending managers can", async () => {
	for (const status of ["rejected", "approved"]) {
		claim.status = status;
		role = "owner";
		expect((await approve()).status).toBe(409);
	}
	claim.status = "pending";
	for (const value of [null, "member"]) {
		role = value;
		expect((await approve()).status).toBe(403);
	}
	expect(writes).toBe(0);
	role = "admin";
	owned = true;
	expect((await approve()).status).toBe(409);
	expect(writes).toBe(0);
	owned = false;
	expect((await approve()).status).toBe(200);
	expect(claim.status).toBe("approved");
	expect(writes).toBe(2);
	expect((await approve()).status).toBe(409);
	expect(writes).toBe(2);
});
