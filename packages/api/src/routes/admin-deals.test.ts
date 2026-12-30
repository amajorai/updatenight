import { beforeEach, describe, expect, it } from "bun:test";
import { buildDealDocument } from "@updatenight/db/deals";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	app,
	CAMPAIGN_ID,
	CONTACT_ID,
	call,
	contacts,
	contactUpdates,
	createDealCalls,
	DEAL_ID,
	deals,
	lastDealFilter,
	lastDealUpdate,
	planDealPatch,
	type Row,
	resetAdminDeals,
	storedDeal,
} from "./admin-deals.fixtures.ts";

const NOW = new Date("2026-11-29T09:00:00.000Z");

beforeEach(resetAdminDeals);

describe("admin deals guard", () => {
	const routes: [string, string, unknown?][] = [
		["GET", "/campaigns"],
		["POST", "/campaigns", {}],
		["PATCH", `/campaigns/${CAMPAIGN_ID}`, { name: "x" }],
		["GET", "/deals"],
		["POST", "/deals", {}],
		["PATCH", `/deals/${DEAL_ID}`, { status: "published" }],
		["GET", `/deals/${DEAL_ID}`],
		["GET", "/merchant-contacts"],
		["PATCH", `/merchant-contacts/${CONTACT_ID}`, { optedOut: true }],
	];

	it("answers 401 to a visitor without a session on every route", async () => {
		for (const [method, path, body] of routes) {
			expect((await call(path, { method, body })).status).toBe(401);
		}
	});

	it("answers 403 to users and editors on every route", async () => {
		for (const role of ["user", "editor"]) {
			for (const [method, path, body] of routes) {
				expect((await call(path, { method, body, role })).status).toBe(403);
			}
		}
		expect(lastDealUpdate).toBeUndefined();
		expect(createDealCalls).toHaveLength(0);
		expect(contactUpdates).toHaveLength(0);
		expect(contacts[0]?.optedOut).toBe(false);
	});

	it("refuses a cookie mutation from a foreign origin even for an admin", async () => {
		const response = await app.request(`/deals/${DEAL_ID}`, {
			method: "PATCH",
			headers: {
				"Content-Type": "application/json",
				cookie: "session=1",
				origin: "https://evil.example",
				"x-test-role": "admin",
			},
			body: JSON.stringify({ status: "published" }),
		});
		expect(response.status).toBe(403);
		expect(lastDealUpdate).toBeUndefined();
	});
});

describe("admin deals list", () => {
	it("filters by status and by campaign slug, and 404s an unknown campaign", async () => {
		const response = await call("/deals?status=draft&campaign=12-12-2026", {
			role: "admin",
		});
		expect(response.status).toBe(200);
		expect(lastDealFilter).toEqual({
			status: "draft",
			campaignId: CAMPAIGN_ID,
		});
		const body = (await response.json()) as { deals: Row[]; total: number };
		expect(body.total).toBe(1);
		expect(
			(await call("/deals?campaign=missing", { role: "admin" })).status
		).toBe(404);
	});

	it("searches merchant and headline literally", async () => {
		await call("/deals?q=a.b(", { role: "admin" });
		const or = lastDealFilter?.$or as { merchantName: { $regex: string } }[];
		expect(or[0]?.merchantName.$regex).toBe("a\\.b\\(");
	});

	it("creates an admin deal through createDeal", async () => {
		const response = await call("/deals", {
			method: "POST",
			role: "admin",
			body: {
				campaignId: CAMPAIGN_ID,
				merchantName: "Kit",
				merchantUrl: "https://kit.example/",
				dealUrl: "https://kit.example/deal",
				kind: "software",
				countries: ["WW"],
				headline: "25% off",
				startsAt: "2026-12-01T00:00:00.000Z",
				endsAt: "2026-12-12T16:00:00.000Z",
				status: "published",
			},
		});
		expect(response.status).toBe(201);
		expect(createDealCalls[0]).toMatchObject({ options: { source: "admin" } });
	});
});

describe("admin deal review", () => {
	const patch = (body: unknown) =>
		call(`/deals/${DEAL_ID}`, { method: "PATCH", role: "admin", body });

	it("publishes a draft, stamps publishedAt and clears a rejection", async () => {
		setRows(deals, [
			storedDeal({ rejectedAt: new Date("2026-11-01T00:00:00.000Z") }),
		]);
		const response = await patch({ status: "published" });
		expect(response.status).toBe(200);
		const set = lastDealUpdate?.$set as Row;
		expect(set.status).toBe("published");
		expect(set.publishedAt).toBeInstanceOf(Date);
		expect(lastDealUpdate?.$unset).toEqual({ rejectedAt: "" });
	});

	it("rejects to expired by default, or to draft, and stamps rejectedAt", async () => {
		await patch({ reject: true });
		expect((lastDealUpdate?.$set as Row).status).toBe("expired");
		expect((lastDealUpdate?.$set as Row).rejectedAt).toBeInstanceOf(Date);
		await patch({ reject: true, status: "draft" });
		expect((lastDealUpdate?.$set as Row).status).toBe("draft");
	});

	it("refuses to publish and reject at once", async () => {
		expect((await patch({ reject: true, status: "published" })).status).toBe(
			400
		);
		expect(lastDealUpdate).toBeUndefined();
	});

	it("checks edits with the createDeal rules and names the field", async () => {
		const badUrl = await patch({ dealUrl: "javascript:alert(1)" });
		expect(badUrl.status).toBe(400);
		expect(((await badUrl.json()) as { field: string }).field).toBe("dealUrl");
		const badWindow = await patch({ endsAt: "2026-11-30T00:00:00.000Z" });
		expect(badWindow.status).toBe(400);
		const badDiscount = await patch({ discountPercent: 120 });
		expect(badDiscount.status).toBe(400);
		expect(lastDealUpdate).toBeUndefined();
	});

	it("refuses a kind the campaign does not take", async () => {
		const response = await patch({ kind: "shop" });
		expect(response.status).toBe(400);
		expect(lastDealUpdate).toBeUndefined();
	});

	it("answers 404 for a deal that does not exist", async () => {
		const response = await call("/deals/d00000000000000000000009", {
			method: "PATCH",
			role: "admin",
			body: { status: "published" },
		});
		expect(response.status).toBe(404);
	});
});

describe("admin single deal", () => {
	it("returns one deal with string ids, and 404 for an unknown id", async () => {
		const response = await call(`/deals/${DEAL_ID}`, { role: "admin" });
		expect(response.status).toBe(200);
		const { deal } = (await response.json()) as { deal: Row };
		expect(deal._id).toBe(DEAL_ID);
		expect(deal.campaignId).toBe(CAMPAIGN_ID);
		expect(deal.source).toBe("scraped");
		expect(
			(await call("/deals/d00000000000000000000009", { role: "admin" })).status
		).toBe(404);
		expect((await call("/deals/not-an-id", { role: "admin" })).status).toBe(
			404
		);
	});
});

describe("planDealPatch", () => {
	const current = storedDeal() as never;

	it("normalizes edited countries and removes emptied optional fields", () => {
		const plan = planDealPatch(
			current,
			{ countries: ["sg", "ww"], code: "", discountPercent: null },
			NOW,
			buildDealDocument as never
		);
		expect(plan).toEqual({
			$set: { countries: ["WW"] },
			$unset: { code: "", discountPercent: "" },
		});
	});

	it("keeps the first publishedAt when a deal is published again", () => {
		const published = storedDeal({
			publishedAt: new Date("2026-11-20T00:00:00.000Z"),
		}) as never;
		const plan = planDealPatch(
			published,
			{ status: "published" },
			NOW,
			buildDealDocument as never
		);
		expect(plan).toEqual({
			$set: { status: "published" },
			$unset: { rejectedAt: "" },
		});
	});

	it("lets an admin set the featured tier and sponsorship", () => {
		const plan = planDealPatch(
			current,
			{ featured: "hero", sponsorshipId: "e00000000000000000000001" },
			NOW,
			buildDealDocument as never
		);
		expect(plan).toEqual({
			$set: { featured: "hero", sponsorshipId: "e00000000000000000000001" },
			$unset: {},
		});
	});
});
