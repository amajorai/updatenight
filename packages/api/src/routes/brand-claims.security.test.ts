import { beforeEach, expect, mock, test } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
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
let brand: Doc = {};
let teams: Doc[] = [];
let writes = 0;
// Runs once the route has read the brand, before it writes.
let afterRead: () => void = () => undefined;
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
		findById: () =>
			fakeQuery(() => {
				const read = { ...brand };
				afterRead();
				return read;
			}),
		findOneAndUpdate: (filter: Doc, update: Doc) => {
			// No write may leave out whose publisher it takes.
			expect(Object.keys(filter)).toEqual(["_id", "orgId"]);
			if (!matchesFilter(brand, filter)) {
				return null;
			}
			applyUpdate(brand, update);
			writes++;
			return brand;
		},
	},
	client: {
		db: () => ({
			collection: () => ({
				findOne: async (filter: Doc) =>
					teams.find((team) => matchesFilter(team, filter)) ?? null,
			}),
		}),
	},
}));
const { admin } = await import("./admin");
const app = new Hono().route("/admin", admin);
const approve = () =>
	app.request("/admin/brand-claims/test/approve", { method: "POST" });

beforeEach(() => {
	afterRead = () => undefined;
	brand = { _id: "brand" };
	claim.status = "pending";
	role = "owner";
	teams = [{ _id: "row-1", id: "org" }];
	writes = 0;
});

test("historical, rejected, revoked and already-owned claims cannot transfer a publisher; valid pending managers can", async () => {
	for (const status of ["rejected", "approved"]) {
		claim.status = status;
		expect((await approve()).status).toBe(409);
	}
	claim.status = "pending";
	for (const value of [null, "member"]) {
		role = value;
		expect((await approve()).status).toBe(403);
	}
	expect(writes).toBe(0);
	role = "admin";
	brand.orgId = "other-org";
	teams.push({ _id: "other-org" });
	expect((await approve()).status).toBe(409);
	expect(brand.orgId).toBe("other-org");
	expect(writes).toBe(0);
	brand.orgId = null;
	expect((await approve()).status).toBe(200);
	expect(claim.status).toBe("approved");
	expect(writes).toBe(2);
	expect((await approve()).status).toBe(409);
	expect(writes).toBe(2);
});

test("a publisher of a deleted team goes to the claimant, without the domain proof of that team", async () => {
	Object.assign(brand, {
		orgId: "deleted-org",
		verified: true,
		verifiedBy: "domain",
		verifiedDomain: "acme.test",
	});
	expect((await approve()).status).toBe(200);
	expect(brand).toEqual({ _id: "brand", orgId: "org", verified: true });
	expect(claim.status).toBe("approved");
});

test("of two claims on a publisher of a deleted team only one gets it", async () => {
	brand.orgId = "deleted-org";
	// The other claim is approved between the read and the write of this one.
	afterRead = () => {
		brand.orgId = "faster-org";
	};
	expect((await approve()).status).toBe(409);
	expect(brand.orgId).toBe("faster-org");
	expect(claim.status).toBe("pending");
	expect(writes).toBe(0);
});

test("an approval that broke off after the publisher was given can be finished", async () => {
	Object.assign(brand, {
		orgId: "org",
		verified: true,
		verifiedBy: "domain",
		verifiedDomain: "acme.test",
	});
	expect((await approve()).status).toBe(200);
	expect(claim.status).toBe("approved");
	expect(brand).toEqual({
		_id: "brand",
		orgId: "org",
		verified: true,
		verifiedBy: "domain",
		verifiedDomain: "acme.test",
	});
});
