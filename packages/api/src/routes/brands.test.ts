import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

let currentUser: AppEnv["Variables"]["user"] = {
	id: "publisher-user",
	email: "publisher@example.test",
	role: "user",
};
let currentBrand: Record<string, unknown> | null = {
	_id: "brand-1",
	slug: "vector-atlas",
	name: "Vector Atlas",
};
let pendingClaim: Record<string, unknown> | null = null;

const connectMongo = mock(async () => undefined);
const findBrand = mock((_filter: Record<string, unknown>) =>
	Object.assign(Promise.resolve(currentBrand), {
		lean: async () => currentBrand,
	})
);
const countPublishedEntries = mock(async () => 2);
const findPendingClaim = mock(async () => pendingClaim);
const createClaim = mock(async (claim: Record<string, unknown>) => claim);
let currentMembership: { role: string } | null = { role: "owner" };
const findMember = mock(
	async (_filter: { organizationId: string; userId: string }) =>
		currentMembership
);

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
	requireRoleMiddleware:
		(role: string) => async (context: Context<AppEnv>, next: Next) => {
			if (!currentUser) {
				return context.json({ error: "Unauthorized" }, 401);
			}
			if (role === "admin" && currentUser.role !== "admin") {
				return context.json({ error: "Forbidden" }, 403);
			}
			await next();
		},
}));
mock.module("@updatenight/db", () => ({
	Brand: { findOne: findBrand },
	BrandClaim: { create: createClaim, findOne: findPendingClaim },
	Entry: { countDocuments: countPublishedEntries },
	client: { db: () => ({ collection: () => ({ findOne: findMember }) }) },
	connectMongo,
}));

const { brands } = await import("./brands.ts");

beforeEach(() => {
	currentUser = {
		id: "publisher-user",
		email: "publisher@example.test",
		role: "user",
	};
	currentBrand = { _id: "brand-1", slug: "vector-atlas", name: "Vector Atlas" };
	pendingClaim = null;
	currentMembership = { role: "owner" };
	findMember.mockClear();
	connectMongo.mockClear();
	findBrand.mockClear();
	countPublishedEntries.mockClear();
	findPendingClaim.mockClear();
	createClaim.mockClear();
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("publisher directory workflows", () => {
	it("returns public publisher details with only published entry counts", async () => {
		const response = await brands.request("/vector-atlas");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			_id: "brand-1",
			slug: "vector-atlas",
			name: "Vector Atlas",
			entryCount: 2,
		});
		expect(countPublishedEntries).toHaveBeenCalledWith({
			brandId: "brand-1",
			status: "published",
		});
	});

	it("records an ownership claim under the signed-in user and organization", async () => {
		const response = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				orgId: "org-1",
				note: "  I maintain this publisher.  ",
			}),
		});

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ ok: true });
		expect(findPendingClaim).toHaveBeenCalledWith({
			brandId: "brand-1",
			orgId: "org-1",
			status: "pending",
		});
		expect(createClaim).toHaveBeenCalledWith({
			brandId: "brand-1",
			orgId: "org-1",
			userId: "publisher-user",
			note: "I maintain this publisher.",
		});
	});

	it("requires organization details and prevents duplicate or already claimed publishers", async () => {
		const missingOrg = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Claim" }),
		});
		expect(missingOrg.status).toBe(400);
		expect(createClaim).not.toHaveBeenCalled();

		pendingClaim = { _id: "claim-1", status: "pending" };
		const duplicate = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId: "org-1" }),
		});
		expect(duplicate.status).toBe(409);

		pendingClaim = null;
		currentBrand = {
			_id: "brand-1",
			slug: "vector-atlas",
			orgId: "existing-org",
		};
		const claimed = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId: "org-1" }),
		});
		expect(claimed.status).toBe(409);
		expect(createClaim).not.toHaveBeenCalled();
	});

	it("refuses a claim for an organization the user does not manage", async () => {
		const claim = () =>
			brands.request("/vector-atlas/claim", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ orgId: "org-1" }),
			});

		currentMembership = null;
		expect((await claim()).status).toBe(403);
		expect(findMember).toHaveBeenCalledWith({
			organizationId: "org-1",
			userId: "publisher-user",
		});

		currentMembership = { role: "member" };
		expect((await claim()).status).toBe(403);

		expect(findBrand).not.toHaveBeenCalled();
		expect(createClaim).not.toHaveBeenCalled();
	});

	it("requires sign-in before accepting publisher claims", async () => {
		currentUser = null;
		const response = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId: "org-1" }),
		});

		expect(response.status).toBe(401);
		expect(findBrand).not.toHaveBeenCalled();
		expect(createClaim).not.toHaveBeenCalled();
	});
});
