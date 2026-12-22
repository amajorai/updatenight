import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	buildDealDocument,
	campaignSchedule,
	DealInputError,
	normalizeDealCountries,
} from "@updatenight/db/deals";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

type Row = Record<string, unknown> & { _id: string };

const CAMPAIGN_ID = "c00000000000000000000001";
const DEAL_ID = "d00000000000000000000001";
const NOW = new Date("2026-11-29T09:00:00.000Z");

let campaigns: Row[] = [];
let deals: Row[] = [];
let lastDealUpdate: Record<string, unknown> | undefined;
let lastCampaignSet: Record<string, unknown> | undefined;
let lastDealFilter: Record<string, unknown> | undefined;
let createDealCalls: unknown[] = [];
let contacts: Row[] = [];
let lastContactFilter: Record<string, unknown> | undefined;
let contactUpdates: { filter: Row; update: { $set: Row } }[] = [];
const CONTACT_ID = "e00000000000000000000001";

const lean = <T>(value: T) => ({
	select: () => ({ lean: () => Promise.resolve(value) }),
	lean: () => Promise.resolve(value),
});

mock.module("@updatenight/db", () => ({
	buildDealDocument,
	campaignSchedule,
	DealInputError,
	normalizeDealCountries,
	createDeal: (input: unknown, options: unknown) => {
		createDealCalls.push({ input, options });
		return Promise.resolve({
			created: true,
			id: "new",
			rejected: false,
			status: "draft",
		});
	},
	Campaign: {
		find: () => ({
			sort: () => ({ lean: () => Promise.resolve(campaigns) }),
		}),
		findOne: (filter: Row) =>
			lean(
				campaigns.find(
					(row) => row._id === filter._id || row.slug === filter.slug
				) ?? null
			),
		findById: (id: string) =>
			lean(campaigns.find((row) => row._id === String(id)) ?? null),
		findByIdAndUpdate: (id: string, update: { $set: Row }) => {
			lastCampaignSet = update.$set;
			const row = campaigns.find((item) => item._id === String(id));
			return lean(row ? { ...row, ...update.$set } : null);
		},
		create: (doc: Row) => {
			if (campaigns.some((row) => row.slug === doc.slug)) {
				return Promise.reject(
					Object.assign(new Error("dup"), { code: 11_000 })
				);
			}
			const row = { ...doc, _id: "c00000000000000000000099" };
			campaigns.push(row);
			return Promise.resolve({ toObject: () => row });
		},
	},
	MerchantContact: {
		find: (filter: Record<string, unknown>) => {
			lastContactFilter = filter;
			const chain = {
				sort: () => chain,
				skip: () => chain,
				limit: () => chain,
				lean: () => Promise.resolve(contacts),
			};
			return chain;
		},
		countDocuments: () => Promise.resolve(contacts.length),
		updateOne: (filter: Row, update: { $set: Row }) => {
			contactUpdates.push({ filter, update });
			const row = contacts.find(
				(item) => item._id === String(filter._id) && item.optedOut !== true
			);
			if (row) {
				Object.assign(row, update.$set);
			}
			return Promise.resolve({ modifiedCount: row ? 1 : 0 });
		},
		findById: (id: string) =>
			lean(contacts.find((row) => row._id === String(id)) ?? null),
	},
	Deal: {
		find: (filter: Record<string, unknown>) => {
			lastDealFilter = filter;
			const chain = {
				sort: () => chain,
				skip: () => chain,
				limit: () => chain,
				lean: () => Promise.resolve(deals),
			};
			return chain;
		},
		countDocuments: () => Promise.resolve(deals.length),
		findById: (id: string) =>
			lean(deals.find((row) => row._id === String(id)) ?? null),
		findByIdAndUpdate: (id: string, update: Record<string, unknown>) => {
			lastDealUpdate = update;
			const row = deals.find((item) => item._id === String(id));
			return lean(
				row ? { ...row, ...((update.$set as Row | undefined) ?? {}) } : null
			);
		},
	},
}));

const routes = await import("./admin-deals.ts");
const { adminDeals, campaignDatesError, planDealPatch } = routes;

// The real API sets the user from the session; here a header picks the role.
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set("user", role ? { id: "u1", email: "admin@example.com", role } : null);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/", adminDeals);

function call(
	path: string,
	init: { method?: string; body?: unknown; role?: string } = {}
) {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	if (init.role !== undefined) {
		headers["x-test-role"] = init.role;
	}
	return app.request(path, {
		method: init.method ?? "GET",
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	});
}

function storedDeal(fields: Partial<Row> = {}): Row {
	return {
		_id: DEAL_ID,
		campaignId: CAMPAIGN_ID,
		merchantName: "Notes",
		merchantUrl: "https://notes.example/",
		dealUrl: "https://notes.example/deal",
		kind: "software",
		countries: ["SG"],
		headline: "50% off",
		discountPercent: 50,
		code: "SAVE50",
		startsAt: new Date("2026-12-01T00:00:00.000Z"),
		endsAt: new Date("2026-12-12T16:00:00.000Z"),
		status: "draft",
		featured: "none",
		source: "scraped",
		...fields,
	};
}

beforeEach(() => {
	campaigns = [
		{
			_id: CAMPAIGN_ID,
			slug: "12-12-2026",
			kinds: ["software"],
			startsAt: new Date("2026-12-11T16:00:00.000Z"),
			endsAt: new Date("2026-12-12T16:00:00.000Z"),
			inviteAt: new Date("2026-11-11T16:00:00.000Z"),
			reminderAt: new Date("2026-12-04T16:00:00.000Z"),
		},
	];
	deals = [storedDeal()];
	lastDealUpdate = undefined;
	lastCampaignSet = undefined;
	lastDealFilter = undefined;
	createDealCalls = [];
	contacts = [
		{
			_id: CONTACT_ID,
			merchantUrl: "https://notes.example/",
			email: "hello@notes.example",
			emailSource: "https://notes.example/contact",
			optedOut: false,
			bounced: false,
			invitedCampaignIds: [{ toString: () => CAMPAIGN_ID }],
		},
	];
	lastContactFilter = undefined;
	contactUpdates = [];
});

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

describe("admin campaigns", () => {
	it("creates a campaign with invite and reminder 30 and 7 days before the start", async () => {
		const response = await call("/campaigns", {
			method: "POST",
			role: "admin",
			body: {
				slug: "bfcm-2028",
				name: "BFCM 2028",
				startsAt: "2028-11-24T00:00:00.000Z",
				endsAt: "2028-11-28T08:00:00.000Z",
				countries: ["ww", "sg"],
				kinds: ["software", "shop", "shop"],
			},
		});
		expect(response.status).toBe(201);
		const { campaign } = (await response.json()) as { campaign: Row };
		expect(campaign.countries).toEqual(["WW"]);
		expect(campaign.kinds).toEqual(["software", "shop"]);
		expect(campaign.status).toBe("upcoming");
		expect(new Date(campaign.inviteAt as string).toISOString()).toBe(
			"2028-10-25T00:00:00.000Z"
		);
		expect(new Date(campaign.reminderAt as string).toISOString()).toBe(
			"2028-11-17T00:00:00.000Z"
		);
	});

	it("answers 409 for a slug that exists and 400 for bad dates or slug", async () => {
		const base = {
			name: "Again",
			startsAt: "2026-12-11T16:00:00.000Z",
			endsAt: "2026-12-12T16:00:00.000Z",
			countries: ["SG"],
			kinds: ["shop"],
		};
		const post = (body: unknown) =>
			call("/campaigns", { method: "POST", role: "admin", body });
		expect((await post({ ...base, slug: "12-12-2026" })).status).toBe(409);
		expect(
			(
				await post({
					...base,
					slug: "backwards",
					endsAt: "2026-12-01T00:00:00.000Z",
				})
			).status
		).toBe(400);
		expect((await post({ ...base, slug: "Not A Slug" })).status).toBe(400);
		expect(
			(await post({ ...base, slug: "bad-country", countries: ["SGP"] })).status
		).toBe(400);
	});

	it("checks a patch against the stored dates", async () => {
		const tooEarly = await call(`/campaigns/${CAMPAIGN_ID}`, {
			method: "PATCH",
			role: "admin",
			body: { endsAt: "2026-12-01T00:00:00.000Z" },
		});
		expect(tooEarly.status).toBe(400);
		expect(lastCampaignSet).toBeUndefined();
		const ok = await call(`/campaigns/${CAMPAIGN_ID}`, {
			method: "PATCH",
			role: "admin",
			body: { status: "closed", countries: ["my", "sg"] },
		});
		expect(ok.status).toBe(200);
		expect(lastCampaignSet).toEqual({
			status: "closed",
			countries: ["MY", "SG"],
		});
	});

	it("rejects an invite after the start", () => {
		expect(
			campaignDatesError({
				startsAt: new Date("2026-12-11T16:00:00.000Z"),
				endsAt: new Date("2026-12-12T16:00:00.000Z"),
				inviteAt: new Date("2026-12-11T17:00:00.000Z"),
				reminderAt: new Date("2026-12-04T16:00:00.000Z"),
			})
		).toBe("inviteAt must not be after startsAt");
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
		deals = [storedDeal({ rejectedAt: new Date("2026-11-01T00:00:00.000Z") })];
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

describe("admin merchant contacts", () => {
	it("lists contacts with filters and literal search, campaign ids as strings", async () => {
		const response = await call(
			"/merchant-contacts?optedOut=false&bounced=true&q=a.b",
			{ role: "admin" }
		);
		expect(response.status).toBe(200);
		expect(lastContactFilter).toMatchObject({
			optedOut: false,
			bounced: true,
		});
		const or = lastContactFilter?.$or as { email: { $regex: string } }[];
		expect(or[2]?.email.$regex).toBe("a\\.b");
		const body = (await response.json()) as {
			contacts: Row[];
			total: number;
		};
		expect(body.total).toBe(1);
		expect(body.contacts[0]?.invitedCampaignIds).toEqual([CAMPAIGN_ID]);
	});

	it("filters complained, where false also matches a contact without the field", async () => {
		await call("/merchant-contacts?complained=true", { role: "admin" });
		expect(lastContactFilter).toEqual({ complained: true });
		await call("/merchant-contacts?complained=false", { role: "admin" });
		expect(lastContactFilter).toEqual({ complained: { $ne: true } });
		expect(
			(await call("/merchant-contacts?complained=yes", { role: "admin" }))
				.status
		).toBe(400);
	});

	it("always returns the opted-out, bounced and complained flags", async () => {
		contacts = [
			{
				_id: CONTACT_ID,
				merchantUrl: "https://old.example/",
				email: "hi@old.example",
				emailSource: "https://old.example/",
				complained: true,
			},
		];
		const response = await call("/merchant-contacts", { role: "admin" });
		const { contacts: out } = (await response.json()) as { contacts: Row[] };
		expect(out[0]).toMatchObject({
			optedOut: false,
			bounced: false,
			complained: true,
			invitedCampaignIds: [],
		});
	});

	it("opts a contact out and stamps the time once", async () => {
		const patch = () =>
			call(`/merchant-contacts/${CONTACT_ID}`, {
				method: "PATCH",
				role: "admin",
				body: { optedOut: true },
			});
		const first = await patch();
		expect(first.status).toBe(200);
		const { contact } = (await first.json()) as { contact: Row };
		expect(contact.optedOut).toBe(true);
		const stamped = contacts[0]?.optedOutAt;
		expect(stamped).toBeInstanceOf(Date);
		await patch();
		expect(contacts[0]?.optedOutAt).toBe(stamped);
	});

	it("accepts nothing but { optedOut: true }: no opt back in, no other field", async () => {
		const patch = (body: unknown) =>
			call(`/merchant-contacts/${CONTACT_ID}`, {
				method: "PATCH",
				role: "admin",
				body,
			});
		expect((await patch({ optedOut: false })).status).toBe(400);
		expect((await patch({ optedOut: true, email: "x@y.example" })).status).toBe(
			400
		);
		expect((await patch({ bounced: true })).status).toBe(400);
		expect((await patch({})).status).toBe(400);
		expect(contactUpdates).toHaveLength(0);
		expect(contacts[0]?.optedOut).toBe(false);
	});

	it("answers 404 for a contact that does not exist", async () => {
		const response = await call("/merchant-contacts/e00000000000000000000009", {
			method: "PATCH",
			role: "admin",
			body: { optedOut: true },
		});
		expect(response.status).toBe(404);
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
