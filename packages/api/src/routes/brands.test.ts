import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { roleGuards } from "../../test-fixtures/test-app.ts";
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
const findBrand = mock((_filter: Record<string, unknown>) => {
	const query = Object.assign(Promise.resolve(currentBrand), {
		lean: async () => currentBrand,
		select: () => query,
	});
	return query;
});
const countPublishedEntries = mock(async () => 2);
const countPublishedStories = mock(
	async (_filter: Record<string, unknown>) => 5
);
let brandListSelect: string | undefined;
let brandEntriesSelect: string | undefined;
let brandEntriesFilter: Record<string, unknown> | undefined;
const listBrands = mock((_filter?: Record<string, unknown>) => ({
	select(value: string) {
		brandListSelect = value;
		return { sort: () => ({ lean: async () => [currentBrand] }) };
	},
}));
const findBrandEntries = mock((filter: Record<string, unknown>) => {
	brandEntriesFilter = filter;
	return {
		select(value: string) {
			brandEntriesSelect = value;
			return { sort: () => ({ lean: async () => [] }) };
		},
	};
});
const findPendingClaim = mock(async () => pendingClaim);
const createClaim = mock(async (claim: Record<string, unknown>) => ({
	...claim,
	_id: "new-claim",
}));
// The open claims of the team as they are after the new one is stored.
let openClaims: { _id: string }[] = [];
let openClaimsQuery: QueryLog = {};
const deleteClaim = mock(async (_filter: Record<string, unknown>) => ({
	deletedCount: 1,
}));
let currentMembership: { role: string } | null = { role: "owner" };
// The role of a colleague, null for one who left the team.
let colleague: { role: string } | null = null;
const findMember = mock(
	async (filter: { organizationId: string; userId: string }) =>
		filter.userId === "colleague" ? colleague : currentMembership
);
const updateClaim = mock(
	async (_filter: Record<string, unknown>, _update: Record<string, unknown>) =>
		pendingClaim
);
// Whether the team that a claimed publisher names is still there.
let teamExists = true;
const findTeam = mock(async (_filter: Record<string, unknown>) =>
	teamExists ? { _id: "existing-org" } : null
);

mock.module("../middleware/guards.ts", () => roleGuards(() => currentUser));
mock.module("@updatenight/db", () => ({
	Brand: { find: listBrands, findOne: findBrand },
	BrandClaim: {
		create: createClaim,
		deleteOne: deleteClaim,
		find: () => fakeQuery(() => openClaims, openClaimsQuery),
		findOne: findPendingClaim,
		findOneAndUpdate: updateClaim,
	},
	Entry: { countDocuments: countPublishedEntries, find: findBrandEntries },
	News: { countDocuments: countPublishedStories },
	client: {
		db: () => ({
			collection: (name: string) => ({
				findOne: name === "organization" ? findTeam : findMember,
			}),
		}),
	},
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
	openClaims = [{ _id: "new-claim" }];
	openClaimsQuery = {};
	currentMembership = { role: "owner" };
	teamExists = true;
	findMember.mockClear();
	connectMongo.mockClear();
	findBrand.mockClear();
	countPublishedEntries.mockClear();
	findPendingClaim.mockClear();
	createClaim.mockClear();
	deleteClaim.mockClear();
	updateClaim.mockClear();
	colleague = null;
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("publisher directory workflows", () => {
	it("shows a publisher whose team was deleted as free, so it can be claimed", async () => {
		currentBrand = {
			_id: "brand-1",
			name: "Vector Atlas",
			orgId: "team-1",
			slug: "vector-atlas",
			verified: true,
			verifiedBy: "domain",
			verifiedDomain: "atlas.example.test",
		};
		const read = async () => (await brands.request("/vector-atlas")).json();

		expect(await read()).toMatchObject({ orgId: "team-1", verified: true });

		teamExists = false;
		expect(await read()).toEqual({
			_id: "brand-1",
			entryCount: 2,
			name: "Vector Atlas",
			newsCount: 5,
			slug: "vector-atlas",
			verified: false,
		});
	});

	it("returns public publisher details with only published entry and story counts", async () => {
		const response = await brands.request("/vector-atlas");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			_id: "brand-1",
			slug: "vector-atlas",
			name: "Vector Atlas",
			entryCount: 2,
			newsCount: 5,
		});
		expect(countPublishedEntries).toHaveBeenCalledWith({
			brandId: "brand-1",
			status: "published",
		});
		expect(countPublishedStories).toHaveBeenCalledWith({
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

		pendingClaim = {
			_id: "claim-1",
			status: "pending",
			userId: "publisher-user",
		};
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

	it("lets a colleague take over the open claim of somebody who may no longer claim", async () => {
		const claim = (note?: string) =>
			brands.request("/vector-atlas/claim", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ note, orgId: "org-1" }),
			});
		pendingClaim = { _id: "claim-1", status: "pending", userId: "colleague" };

		// While the colleague manages the team, their claim is the claim.
		colleague = { role: "admin" };
		expect((await claim()).status).toBe(409);
		expect(updateClaim).not.toHaveBeenCalled();

		const theirs = { _id: "claim-1", status: "pending", userId: "colleague" };
		colleague = null;
		expect((await claim(" Mine now ")).status).toBe(201);
		expect(updateClaim).toHaveBeenLastCalledWith(theirs, {
			$set: { note: "Mine now", userId: "publisher-user" },
		});
		colleague = { role: "member" };
		expect((await claim()).status).toBe(201);
		expect(updateClaim).toHaveBeenLastCalledWith(theirs, {
			$set: { userId: "publisher-user" },
			$unset: { note: 1 },
		});
		expect(createClaim).not.toHaveBeenCalled();
	});

	it("keeps the first of two claims made at the same moment", async () => {
		const claim = () =>
			brands.request("/vector-atlas/claim", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ orgId: "org-1" }),
			});

		expect((await claim()).status).toBe(201);
		expect(deleteClaim).not.toHaveBeenCalled();
		expect(openClaimsQuery.sort).toEqual({ createdAt: 1, _id: 1 });

		openClaims = [{ _id: "earlier-claim" }];
		expect((await claim()).status).toBe(409);
		expect(deleteClaim).toHaveBeenCalledWith({ _id: "new-claim" });
	});

	it("takes a claim for a publisher whose team was deleted", async () => {
		currentBrand = {
			_id: "brand-1",
			slug: "vector-atlas",
			orgId: "deleted-org",
		};
		teamExists = false;
		const response = await brands.request("/vector-atlas/claim", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ orgId: "org-1" }),
		});

		expect(response.status).toBe(201);
		expect(createClaim).toHaveBeenCalledTimes(1);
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
		const refused = await claim();
		expect(refused.status).toBe(403);
		expect(await refused.json()).toEqual({
			error: "Only an owner or an admin of the team can claim a page.",
		});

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

describe("publisher pages of a team", () => {
	it("lists the pages a team runs for its members", async () => {
		const response = await brands.request("/by-org/org-1");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual([currentBrand]);
		expect(listBrands.mock.calls.at(-1)?.[0]).toEqual({ orgId: "org-1" });
		expect(brandListSelect).toContain("website");
	});

	it("refuses anyone outside the team, and visitors", async () => {
		currentMembership = null;
		expect((await brands.request("/by-org/org-1")).status).toBe(403);
		currentUser = null;
		expect((await brands.request("/by-org/org-1")).status).toBe(401);
		expect(listBrands).not.toHaveBeenCalled();
	});
});

describe("public brand list payloads", () => {
	it("lists brands with only the public card fields", async () => {
		const response = await brands.request("/");

		expect(response.status).toBe(200);
		expect(brandListSelect?.split(" ").sort()).toEqual([
			"description",
			"logo",
			"name",
			"slug",
			"verified",
		]);
	});

	it("lists a brand's published entries with the list projection", async () => {
		const { ENTRY_LIST_FIELDS } = await import("../lib/entry-list-query.ts");
		const response = await brands.request("/vector-atlas/entries");

		expect(response.status).toBe(200);
		expect(brandEntriesSelect).toBe(ENTRY_LIST_FIELDS);
		expect(brandEntriesFilter).toEqual({
			brandId: "brand-1",
			status: "published",
		});
	});
});
