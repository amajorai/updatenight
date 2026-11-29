import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import { createHmac } from "node:crypto";
import {
	signDealFormToken,
	signUnsubscribeToken,
} from "@updatenight/db/deal-tokens";
import { buildDealDocument, DealInputError } from "@updatenight/db/deals";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

type Row = Record<string, unknown>;

const ENV_KEYS = [
	"CORS_ORIGIN",
	"DEALS_CHECKOUT_ENABLED",
	"DEALS_EMAIL_WEBHOOK_SECRET",
	"DEALS_TOKEN_SECRET",
	"DEALS_TOKEN_SECRET_PREVIOUS",
] as const;
const originalEnv = Object.fromEntries(
	ENV_KEYS.map((key) => [key, process.env[key]])
);

const TOKEN_SECRET = "route-test-secret-0123456789-abcdefghij";
const KEYS = { current: TOKEN_SECRET };
const WEBHOOK_KEY = Buffer.from("email-events-route-test-key-0123456789");
const WEBHOOK_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;

const CONTACT = "a00000000000000000000001";
const OTHER_CONTACT = "a00000000000000000000002";
const CAMPAIGN = "c00000000000000000000001";
const OTHER_CAMPAIGN = "c00000000000000000000002";
const DEAL = "d00000000000000000000001";
const OTHER_MERCHANT_DEAL = "d00000000000000000000002";
const OTHER_CAMPAIGN_DEAL = "d00000000000000000000003";
const DAY = 86_400_000;
const START = new Date(Date.now() + 5 * DAY);
const END = new Date(Date.now() + 6 * DAY);

// ---------------------------------------------------------------------------
// An in-memory stand-in for the models the routes use
// ---------------------------------------------------------------------------

let contacts: Row[] = [];
let campaigns: Row[] = [];
let deals: Row[] = [];
let emails: Row[] = [];
let sponsorships: Row[] = [];
let writes: { filter: Row; model: string; update: Row }[] = [];
let reads: string[] = [];
let createdDeals: Row[] = [];
let duplicateDeal = false;
let nextId = 1;

function same(left: unknown, right: unknown): boolean {
	if (left instanceof Date && right instanceof Date) {
		return left.getTime() === right.getTime();
	}
	if (typeof left === "boolean" || typeof right === "boolean") {
		return left === right;
	}
	return String(left) === String(right);
}

function meets(value: unknown, condition: unknown): boolean {
	if (
		!condition ||
		typeof condition !== "object" ||
		condition instanceof Date ||
		Array.isArray(condition)
	) {
		return same(value, condition);
	}
	const ops = condition as {
		$exists?: boolean;
		$gt?: Date;
		$in?: unknown[];
		$ne?: unknown;
	};
	if ("$exists" in ops && (value !== undefined) !== ops.$exists) {
		return false;
	}
	if ("$ne" in ops && value !== undefined && same(value, ops.$ne)) {
		return false;
	}
	if (ops.$in && !ops.$in.some((item) => same(value, item))) {
		return false;
	}
	if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
		return false;
	}
	return true;
}

function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$or") {
			return (condition as Row[]).some((option) => matches(row, option));
		}
		return meets(row[key], condition);
	});
}

function applyUpdate(row: Row, update: Row): void {
	Object.assign(row, (update.$set as Row | undefined) ?? {});
	for (const [field, value] of Object.entries(
		(update.$max as Row | undefined) ?? {}
	)) {
		const current = row[field];
		if (!(current instanceof Date) || current < (value as Date)) {
			row[field] = value;
		}
	}
}

// Like a Mongoose query: it can be awaited as it is, or after select and
// lean.
function query<T>(read: () => T) {
	const chain: Promise<T> & {
		lean: () => Promise<T>;
		select: () => typeof chain;
	} = Object.assign(Promise.resolve(read()), {
		select: () => chain,
		lean: () => Promise.resolve(read()),
	});
	return chain;
}

function model(name: string, rows: () => Row[]) {
	return {
		findById: (id: unknown) => {
			reads.push(name);
			return query(
				() => rows().find((row) => String(row._id) === String(id)) ?? null
			);
		},
		findOne: (filter: Row) => {
			reads.push(name);
			return query(() => rows().find((row) => matches(row, filter)) ?? null);
		},
		find: (filter: Row) => {
			reads.push(name);
			return query(() => rows().filter((row) => matches(row, filter)));
		},
		countDocuments: (filter: Row) => {
			reads.push(name);
			return Promise.resolve(
				rows().filter((row) => matches(row, filter)).length
			);
		},
		updateOne: (filter: Row, update: Row) => {
			writes.push({ model: name, filter, update });
			const row = rows().find((item) => matches(item, filter));
			if (row) {
				applyUpdate(row, update);
			}
			return Promise.resolve({
				matchedCount: row ? 1 : 0,
				modifiedCount: row ? 1 : 0,
			});
		},
		findOneAndUpdate: (filter: Row, update: Row) => {
			writes.push({ model: name, filter, update });
			return Promise.resolve(null);
		},
		create: (doc: Row) => {
			const row = {
				_id: `f${String(nextId++).padStart(23, "0")}`,
				createdAt: new Date(),
				...doc,
			};
			rows().push(row);
			return Promise.resolve(row);
		},
		deleteOne: (filter: Row) => {
			const index = rows().findIndex((row) => matches(row, filter));
			if (index >= 0) {
				rows().splice(index, 1);
			}
			return Promise.resolve({ deletedCount: index >= 0 ? 1 : 0 });
		},
	};
}

// The Mongo budget counters behind public write admission, with the same
// outcome as the real collection: an update of a full counter matches
// nothing, and an upsert on it fails as a duplicate key.
const budgets = new Map<string, number>();
const budgetCollection = {
	createIndex: async () => "index",
	updateOne: (
		filter: { _id: string; count: { $gt?: number; $lt?: number } },
		update: { $inc: { count: number } },
		options?: { upsert?: boolean }
	) => {
		const current = budgets.get(filter._id);
		const limit = filter.count.$lt;
		if (limit === undefined) {
			if (current && current > 0) {
				budgets.set(filter._id, current + update.$inc.count);
			}
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		if (current === undefined) {
			if (!options?.upsert) {
				return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
			}
			budgets.set(filter._id, 1);
			return Promise.resolve({ modifiedCount: 0, upsertedCount: 1 });
		}
		if (current < limit) {
			budgets.set(filter._id, current + 1);
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		if (options?.upsert) {
			return Promise.reject(Object.assign(new Error("dup"), { code: 11_000 }));
		}
		return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
	},
};

class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
let checkoutError: Error | null = null;
const createDealSlotCheckout = mock(
	(_slot: string, _key: string, _successUrl: string) =>
		checkoutError
			? Promise.reject(checkoutError)
			: Promise.resolve({ url: "https://checkout.example.test/deal-slot" })
);
const syncSponsoredEntry = mock(async (_entryId: unknown) => undefined);

mock.module("@updatenight/db", () => ({
	connectMongo: async () => ({
		connection: {
			getClient: () => ({
				db: () => ({ collection: () => budgetCollection }),
			}),
		},
	}),
	View: { collection: { createIndex: async () => "index" } },
	Campaign: model("Campaign", () => campaigns),
	Deal: model("Deal", () => deals),
	MerchantContact: model("MerchantContact", () => contacts),
	OutboundEmail: model("OutboundEmail", () => emails),
	Sponsorship: model("Sponsorship", () => sponsorships),
	Entry: model("Entry", () => []),
	DealInputError,
	// The real rules of createDeal, without its database: what would be
	// stored is kept in createdDeals.
	createDeal: (input: never, options: never) => {
		const fields = buildDealDocument(input, options) as unknown as Row;
		if (duplicateDeal) {
			return Promise.resolve({
				created: false,
				id: DEAL,
				rejected: false,
				status: "draft",
			});
		}
		const id = `e${String(nextId++).padStart(23, "0")}`;
		const row = { _id: id, ...fields };
		createdDeals.push(row);
		deals.push(row);
		return Promise.resolve({
			created: true,
			id,
			rejected: false,
			status: fields.status,
		});
	},
}));
mock.module("@updatenight/payments", () => ({
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createDealSlotCheckout,
}));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	syncSponsoredEntry,
}));

const { dealsOwner } = await import("./deals-owner.ts");
const { sponsorships: sponsorshipRoutes } = await import("./sponsorships.ts");

const app = new Hono<AppEnv>();
app.route("/deals", dealsOwner);
app.route("/sponsorships", sponsorshipRoutes);

// ---------------------------------------------------------------------------
// Fixtures and helpers
// ---------------------------------------------------------------------------

function formToken(
	contactId = CONTACT,
	campaignId = CAMPAIGN,
	expiresAt = END
) {
	return signDealFormToken(KEYS, { contactId, campaignId, expiresAt });
}

function unsubscribeToken(contactId = CONTACT) {
	return signUnsubscribeToken(KEYS, { contactId });
}

/** The token with its contact id replaced; the signature no longer fits. */
function tampered(token: string): string {
	const fields = token.split(".");
	fields[2] = OTHER_CONTACT;
	return fields.join(".");
}

function validBody(overrides: Row = {}): Row {
	return {
		token: formToken(),
		headline: "30% off every plan",
		discountPercent: 30,
		code: "SAVE30",
		countries: ["SG"],
		dealUrl: "https://acme.com/pricing",
		...overrides,
	};
}

function post(
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
) {
	return app.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}

function contactRow(id = CONTACT): Row {
	const row = contacts.find((item) => item._id === id);
	if (!row) {
		throw new Error(`no contact ${id}`);
	}
	return row;
}

function writesTo(name: string) {
	return writes.filter((write) => write.model === name);
}

const logSpies = (["log", "info", "warn", "error", "debug"] as const).map(
	(method) => spyOn(console, method).mockImplementation(() => undefined)
);

/** Everything any console method was called with, as one string. */
function logged(): string {
	return logSpies
		.flatMap((spy) => spy.mock.calls)
		.map((call) => call.map(String).join(" "))
		.join("\n");
}

beforeEach(() => {
	process.env.DEALS_TOKEN_SECRET = TOKEN_SECRET;
	process.env.DEALS_EMAIL_WEBHOOK_SECRET = WEBHOOK_SECRET;
	process.env.CORS_ORIGIN = "https://updatenight.example.test";
	process.env.DEALS_TOKEN_SECRET_PREVIOUS = "";
	process.env.DEALS_CHECKOUT_ENABLED = "";
	contacts = [
		{
			_id: CONTACT,
			merchantUrl: "https://www.acme.com/",
			merchantName: "Acme",
			email: "deals@acme.com",
			emailSource: "https://www.acme.com/contact",
			optedOut: false,
			bounced: false,
		},
		{
			_id: OTHER_CONTACT,
			merchantUrl: "https://other.example/",
			email: "hello@other.example",
			emailSource: "https://other.example/contact",
			optedOut: false,
			bounced: false,
		},
	];
	campaigns = [
		{
			_id: CAMPAIGN,
			slug: "12-12-2026",
			name: "12.12",
			startsAt: START,
			endsAt: END,
			countries: ["SG", "MY"],
			kinds: ["software"],
			status: "open",
		},
		{
			_id: OTHER_CAMPAIGN,
			slug: "bfcm-2027",
			name: "BFCM",
			startsAt: START,
			endsAt: END,
			countries: ["WW"],
			kinds: ["software"],
			status: "upcoming",
		},
	];
	deals = [
		{
			_id: DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://www.acme.com/",
			source: "owner",
			status: "draft",
			featured: "none",
			countries: ["SG"],
		},
		{
			_id: OTHER_MERCHANT_DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://other.example/",
			source: "owner",
			status: "published",
			featured: "none",
			countries: ["SG"],
		},
		{
			_id: OTHER_CAMPAIGN_DEAL,
			campaignId: OTHER_CAMPAIGN,
			merchantUrl: "https://www.acme.com/",
			source: "owner",
			status: "published",
			featured: "none",
			countries: ["WW"],
		},
	];
	emails = [];
	sponsorships = [];
	writes = [];
	reads = [];
	createdDeals = [];
	duplicateDeal = false;
	checkoutError = null;
	budgets.clear();
	createDealSlotCheckout.mockClear();
	for (const spy of logSpies) {
		spy.mockClear();
	}
});

afterEach(() => {
	// No handler may log a token or a secret, whatever the test did.
	const output = logged();
	expect(output).not.toContain(TOKEN_SECRET);
	expect(output).not.toContain(WEBHOOK_SECRET);
	expect(output).not.toContain("v1.f.");
	expect(output).not.toContain("v1.u.");
});

afterAll(() => {
	for (const key of ENV_KEYS) {
		const value = originalEnv[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
	for (const spy of logSpies) {
		spy.mockRestore();
	}
});

// ---------------------------------------------------------------------------
// The form link
// ---------------------------------------------------------------------------

describe("form link checks", () => {
	it("answers the context of a valid link from the stored rows", async () => {
		const response = await post("/deals/submit/context", {
			token: formToken(),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		const body = (await response.json()) as Row;
		expect(body.merchant).toEqual({
			name: "Acme",
			url: "https://www.acme.com/",
			host: "acme.com",
		});
		expect(body.campaign).toMatchObject({
			slug: "12-12-2026",
			name: "12.12",
			countries: ["SG", "MY"],
			kinds: ["software"],
		});
		// One deal of this merchant is already in the campaign.
		expect(body.submitted).toBe(1);
		expect(body.remaining).toBe(4);
		// The checkout is off by default, so nothing is offered.
		expect(body.slots).toEqual([]);
	});

	it("gives every broken link the same answer and reads nothing", async () => {
		const valid = formToken();
		const answers = new Set<string>();
		for (const token of [
			undefined,
			"",
			"not-a-token",
			tampered(valid),
			`${valid.slice(0, -1)}${valid.endsWith("A") ? "B" : "A"}`,
			// An unsubscribe token cannot open the form.
			unsubscribeToken(),
			// Signed with another secret.
			signDealFormToken(
				{ current: "another-secret-another-secret-another" },
				{ contactId: CONTACT, campaignId: CAMPAIGN, expiresAt: END }
			),
			42,
			{ token: valid },
		]) {
			for (const path of ["/deals/submit/context", "/deals/submit"]) {
				const response = await post(path, validBody({ token }));
				expect(response.status).toBe(401);
				answers.add(await response.text());
			}
		}
		expect(answers.size).toBe(1);
		expect(reads).toEqual([]);
		expect(writes).toEqual([]);
		expect(createdDeals).toEqual([]);
		expect(budgets.size).toBe(0);
	});

	it("does not take the form token from the address", async () => {
		const token = formToken();
		const inQuery = await post(`/deals/submit/context?token=${token}`, {});
		expect(inQuery.status).toBe(401);
		const viaGet = await app.request(`/deals/submit/context?token=${token}`);
		expect(viaGet.status).toBe(404);
		const inHeader = await post(
			"/deals/submit/context",
			{},
			{ Authorization: `Bearer ${token}` }
		);
		expect(inHeader.status).toBe(401);
		expect(reads).toEqual([]);
	});

	it("refuses an expired link", async () => {
		const expired = formToken(CONTACT, CAMPAIGN, new Date(Date.now() - 1000));
		for (const path of ["/deals/submit/context", "/deals/submit"]) {
			const response = await post(path, validBody({ token: expired }));
			expect(response.status).toBe(410);
			expect(((await response.json()) as Row).reason).toBe("expired");
		}
		expect(reads).toEqual([]);
		expect(createdDeals).toEqual([]);
	});

	it("refuses a signed link once its campaign is closed or over", async () => {
		const [campaign] = campaigns;
		if (!campaign) {
			throw new Error("fixture");
		}
		campaign.status = "closed";
		expect((await post("/deals/submit", validBody())).status).toBe(410);
		campaign.status = "open";
		// An admin moved the end forward: the token's own expiry is later.
		campaign.endsAt = new Date(Date.now() - 1000);
		expect((await post("/deals/submit", validBody())).status).toBe(410);
		expect(createdDeals).toEqual([]);
	});

	it("refuses a signed link whose contact or campaign is gone", async () => {
		contacts = contacts.filter((row) => row._id !== CONTACT);
		expect((await post("/deals/submit", validBody())).status).toBe(401);
		const gone = formToken(OTHER_CONTACT, "c0000000000000000000dead");
		expect(
			(await post("/deals/submit", validBody({ token: gone }))).status
		).toBe(401);
		expect(createdDeals).toEqual([]);
	});

	it("fails closed without the signing secret", async () => {
		const token = formToken();
		for (const secret of ["", "too-short"]) {
			process.env.DEALS_TOKEN_SECRET = secret;
			const response = await post("/deals/submit", validBody({ token }));
			expect(response.status).toBe(503);
		}
		expect(reads).toEqual([]);
		expect(createdDeals).toEqual([]);
	});

	it("keeps a link of the previous secret working after a rotation", async () => {
		const token = formToken();
		process.env.DEALS_TOKEN_SECRET = "the-new-secret-the-new-secret-the-new";
		expect((await post("/deals/submit/context", { token })).status).toBe(401);
		process.env.DEALS_TOKEN_SECRET_PREVIOUS = TOKEN_SECRET;
		expect((await post("/deals/submit/context", { token })).status).toBe(200);
	});
});

describe("deal submit", () => {
	it("stores a draft owner deal for the merchant and campaign of the link", async () => {
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(201);
		const body = (await response.json()) as { deal: Row; ok: boolean };
		expect(body.ok).toBe(true);
		expect(body.deal.status).toBe("draft");
		expect(createdDeals).toHaveLength(1);
		expect(createdDeals[0]).toMatchObject({
			campaignId: CAMPAIGN,
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			kind: "software",
			countries: ["SG"],
			headline: "30% off every plan",
			discountPercent: 30,
			code: "SAVE30",
			dealUrl: "https://acme.com/pricing",
			startsAt: START,
			endsAt: END,
			source: "owner",
			status: "draft",
			featured: "none",
			clicks: 0,
		});
	});

	it("ignores a merchant, campaign, status, source and position in the body", async () => {
		const response = await post(
			"/deals/submit",
			validBody({
				merchantName: "Somebody Else",
				merchantUrl: "https://other.example/",
				campaignId: OTHER_CAMPAIGN,
				campaign: "bfcm-2027",
				contactId: OTHER_CONTACT,
				status: "published",
				source: "admin",
				featured: "hero",
				sponsorshipId: "b".repeat(24),
				publishedAt: new Date().toISOString(),
				clicks: 9999,
			})
		);
		expect(response.status).toBe(201);
		const [stored] = createdDeals;
		expect(stored).toMatchObject({
			campaignId: CAMPAIGN,
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			source: "owner",
			status: "draft",
			featured: "none",
			clicks: 0,
		});
		expect(stored?.sponsorshipId).toBeUndefined();
		expect(stored?.publishedAt).toBeUndefined();
	});

	it("a link of one campaign cannot put a deal into another", async () => {
		// The token names campaign one; a deal on the other campaign's link
		// needs that campaign's own token.
		await post("/deals/submit", validBody({ campaignId: OTHER_CAMPAIGN }));
		expect(createdDeals[0]?.campaignId).toBe(CAMPAIGN);
		const other = formToken(CONTACT, OTHER_CAMPAIGN);
		await post(
			"/deals/submit",
			validBody({ token: other, dealUrl: "https://acme.com/bfcm" })
		);
		expect(createdDeals[1]?.campaignId).toBe(OTHER_CAMPAIGN);
	});

	it("names the field of a value that cannot be stored", async () => {
		const cases: [Row, string][] = [
			[{ headline: "Hi" }, "headline"],
			[{ headline: "x".repeat(121) }, "headline"],
			[{ discountPercent: 150 }, "discountPercent"],
			[{ code: "<script>" }, "code"],
			[{ countries: [] }, "countries"],
			[{ countries: ["US"] }, "countries"],
			[{ dealUrl: "http://acme.com/pricing" }, "dealUrl"],
			[{ dealUrl: "https://evil.example/acme.com" }, "dealUrl"],
			[{ dealUrl: "javascript:alert(1)" }, "dealUrl"],
			[{ kind: "shop" }, "kind"],
			[{ startsAt: new Date(START.getTime() - DAY).toISOString() }, "startsAt"],
			[{ endsAt: new Date(END.getTime() + DAY).toISOString() }, "endsAt"],
			[{ endsAt: "2026-12-12" }, "endsAt"],
		];
		for (const [override, field] of cases) {
			const response = await post("/deals/submit", validBody(override));
			expect(response.status).toBe(400);
			const body = (await response.json()) as { fields: Row };
			expect(Object.keys(body.fields)).toContain(field);
		}
		expect(createdDeals).toEqual([]);
		// A refused form uses no rate limit budget.
		expect(budgets.size).toBe(0);
	});

	it("refuses a body that is not an object", async () => {
		for (const body of [null, [], "text", 7]) {
			const response = await post("/deals/submit", body);
			expect(response.status).toBe(401);
		}
		expect(createdDeals).toEqual([]);
	});

	it("answers a deal link that is already listed with 409", async () => {
		duplicateDeal = true;
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(409);
		expect(((await response.json()) as Row).reason).toBe("duplicate");
		// No consent is recorded for a submit that stored nothing.
		expect(writesTo("MerchantContact")).toEqual([]);
	});

	it("stops at five deals of one merchant in one campaign", async () => {
		for (let i = 0; i < 4; i++) {
			deals.push({
				_id: `d1000000000000000000000${i}`,
				campaignId: CAMPAIGN,
				merchantUrl: "https://www.acme.com/",
				source: "owner",
				status: "draft",
			});
		}
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(409);
		expect(((await response.json()) as Row).reason).toBe("limit");
		expect(createdDeals).toEqual([]);
	});

	it("limits the submits of one link per hour", async () => {
		// Deals of other merchants do not count for the cap of five, so the
		// limit that answers here is the one of the link.
		deals = [];
		const statuses: number[] = [];
		for (let i = 0; i < 7; i++) {
			const response = await post(
				"/deals/submit",
				validBody({ dealUrl: `https://acme.com/deal-${i}` }),
				{ "x-forwarded-for": `203.0.113.${i}` }
			);
			statuses.push(response.status);
			deals = [];
		}
		expect(statuses).toEqual([201, 201, 201, 201, 201, 429, 429]);
		expect(createdDeals).toHaveLength(5);
	});

	it("limits the submits of one address per hour across links", async () => {
		const statuses: number[] = [];
		for (let i = 0; i < 12; i++) {
			const contactId = `a1000000000000000000${String(i).padStart(4, "0")}`;
			contacts.push({
				_id: contactId,
				merchantUrl: `https://shop${i}.example/`,
				email: `deals@shop${i}.example`,
			});
			const response = await post(
				"/deals/submit",
				validBody({
					token: formToken(contactId),
					dealUrl: `https://shop${i}.example/deal`,
				}),
				{ "x-forwarded-for": "198.51.100.7" }
			);
			statuses.push(response.status);
		}
		expect(statuses.slice(0, 10)).toEqual(new Array(10).fill(201));
		expect(statuses.slice(10)).toEqual([429, 429]);
	});

	it("records the opt-in of a submit without touching an opt-out", async () => {
		contactRow().optedOut = true;
		await post("/deals/submit", validBody());
		expect(contactRow().consentSource).toBe("deal_submitted");
		expect(contactRow().consentAt).toBeInstanceOf(Date);
		expect(contactRow().optedOut).toBe(true);
		for (const write of writesTo("MerchantContact")) {
			expect(JSON.stringify(write.update)).not.toContain("optedOut");
		}
	});

	it("records the invite box as its own opt-in and keeps an earlier one", async () => {
		const earlier = new Date("2026-01-01T00:00:00.000Z");
		contactRow().consentAt = earlier;
		contactRow().consentSource = "slot_purchased";
		await post("/deals/submit", validBody());
		expect(contactRow().consentSource).toBe("slot_purchased");
		expect(contactRow().consentAt).toBe(earlier);
		await post(
			"/deals/submit",
			validBody({ inviteMe: true, dealUrl: "https://acme.com/second" })
		);
		expect(contactRow().consentSource).toBe("invite_checkbox");
		expect(contactRow().consentAt).not.toBe(earlier);
	});

	it("lists the deal of a merchant with a running Deal Pass as pass", async () => {
		contactRow().dealPassUntil = new Date(Date.now() + 30 * DAY);
		await post("/deals/submit", validBody());
		expect(createdDeals[0]?.featured).toBe("pass");
		expect(createdDeals[0]?.status).toBe("draft");
	});

	it("gives nothing for a Deal Pass that is over", async () => {
		contactRow().dealPassUntil = new Date(Date.now() - DAY);
		await post("/deals/submit", validBody());
		expect(createdDeals[0]?.featured).toBe("none");
	});
});

// ---------------------------------------------------------------------------
// Unsubscribe
// ---------------------------------------------------------------------------

describe("unsubscribe", () => {
	it("shows the confirm state on GET and changes nothing", async () => {
		const response = await app.request(
			`/deals/unsubscribe?token=${unsubscribeToken()}`
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			optedOut: false,
			merchant: "Acme",
			email: "d***@acme.com",
		});
		expect(writes).toEqual([]);
		expect(contactRow().optedOut).toBe(false);
	});

	it("unsubscribes at once on the one-click POST of a mail program", async () => {
		const response = await app.request(
			`/deals/unsubscribe?token=${unsubscribeToken()}`,
			{
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: "List-Unsubscribe=One-Click",
			}
		);
		expect(response.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBeInstanceOf(Date);
	});

	it("unsubscribes from the confirm page with the token in the body", async () => {
		const json = await post("/deals/unsubscribe", {
			token: unsubscribeToken(),
		});
		expect(json.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		const form = await app.request("/deals/unsubscribe", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				token: unsubscribeToken(OTHER_CONTACT),
			}).toString(),
		});
		expect(form.status).toBe(200);
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(true);
	});

	it("keeps the first unsubscribe time and never opts back in", async () => {
		const first = new Date("2026-06-01T00:00:00.000Z");
		contactRow().optedOut = true;
		contactRow().optedOutAt = first;
		const response = await post("/deals/unsubscribe", {
			token: unsubscribeToken(),
		});
		expect(response.status).toBe(200);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBe(first);
		for (const write of writes) {
			expect((write.update.$set as Row).optedOut).toBe(true);
		}
	});

	it("only unsubscribes the contact of the token", async () => {
		await post("/deals/unsubscribe", { token: unsubscribeToken() });
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(false);
	});

	it("refuses a form token, a changed token and no token", async () => {
		const valid = unsubscribeToken();
		for (const token of [formToken(), tampered(valid), "", "nonsense"]) {
			const viaQuery = await app.request(
				`/deals/unsubscribe?token=${encodeURIComponent(token)}`,
				{ method: "POST" }
			);
			expect(viaQuery.status).toBe(400);
			const viaBody = await post("/deals/unsubscribe", { token });
			expect(viaBody.status).toBe(400);
			const viaGet = await app.request(
				`/deals/unsubscribe?token=${encodeURIComponent(token)}`
			);
			expect(viaGet.status).toBe(400);
		}
		expect(writes).toEqual([]);
		expect(reads).toEqual([]);
		expect(contactRow().optedOut).toBe(false);
	});

	it("is not held back by any rate limit", async () => {
		for (let i = 0; i < 40; i++) {
			const response = await post("/deals/unsubscribe", {
				token: unsubscribeToken(),
			});
			expect(response.status).toBe(200);
		}
		expect(budgets.size).toBe(0);
	});

	it("answers a link whose contact is gone as unsubscribed", async () => {
		contacts = [];
		const token = unsubscribeToken();
		const view = await app.request(`/deals/unsubscribe?token=${token}`);
		expect(await view.json()).toEqual({
			optedOut: true,
			merchant: null,
			email: null,
		});
		expect((await post("/deals/unsubscribe", { token })).status).toBe(200);
	});

	it("cannot verify without the signing secret", async () => {
		const token = unsubscribeToken();
		process.env.DEALS_TOKEN_SECRET = "";
		expect((await post("/deals/unsubscribe", { token })).status).toBe(503);
		expect(writes).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// Email provider webhook
// ---------------------------------------------------------------------------

function signedEvent(
	event: unknown,
	options: { key?: Buffer; timestamp?: number } = {}
) {
	const body = JSON.stringify(event);
	const id = "msg_test_1";
	const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
	const mac = createHmac("sha256", options.key ?? WEBHOOK_KEY)
		.update(`${id}.${timestamp}.${body}`)
		.digest("base64");
	return {
		body,
		headers: {
			"Content-Type": "application/json",
			"svix-id": id,
			"svix-timestamp": timestamp,
			"svix-signature": `v1,${mac}`,
		},
	};
}

function sendEvent(request: { body: string; headers: Record<string, string> }) {
	return app.request("/deals/email-events", {
		method: "POST",
		headers: request.headers,
		body: request.body,
	});
}

const BOUNCE = { type: "email.bounced", data: { email_id: "re_sent_1" } };
const COMPLAINT = { type: "email.complained", data: { email_id: "re_sent_1" } };

describe("email events webhook", () => {
	beforeEach(() => {
		emails = [
			{
				_id: "b00000000000000000000001",
				merchantContactId: CONTACT,
				campaignId: CAMPAIGN,
				providerId: "re_sent_1",
				status: "sent",
			},
			{
				_id: "b00000000000000000000002",
				merchantContactId: OTHER_CONTACT,
				campaignId: CAMPAIGN,
				providerId: "dry-run:resend-b00000000000000000000002.json",
				status: "dry-run",
			},
		];
	});

	it("refuses an unsigned, wrongly signed, changed or stale event before any read", async () => {
		const good = signedEvent(BOUNCE);
		const requests = [
			{ body: good.body, headers: { "Content-Type": "application/json" } },
			signedEvent(BOUNCE, { key: Buffer.from("k".repeat(32)) }),
			{ ...good, body: good.body.replace("re_sent_1", "re_sent_2") },
			signedEvent(BOUNCE, { timestamp: Math.floor(Date.now() / 1000) - 3600 }),
		];
		for (const request of requests) {
			const response = await sendEvent(request);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error: "Invalid signature" });
		}
		expect(reads).toEqual([]);
		expect(writes).toEqual([]);
	});

	it("fails closed without the webhook secret", async () => {
		process.env.DEALS_EMAIL_WEBHOOK_SECRET = "";
		expect((await sendEvent(signedEvent(BOUNCE))).status).toBe(400);
		expect(reads).toEqual([]);
	});

	it("marks a bounce on the email and its contact", async () => {
		const response = await sendEvent(signedEvent(BOUNCE));
		expect(await response.json()).toEqual({ ok: true, applied: true });
		expect(emails[0]?.status).toBe("bounced");
		expect(contactRow().bounced).toBe(true);
		expect(contactRow().bouncedAt).toBeInstanceOf(Date);
		expect(contactRow(OTHER_CONTACT).bounced).toBe(false);
	});

	it("marks a complaint and unsubscribes the contact", async () => {
		const response = await sendEvent(signedEvent(COMPLAINT));
		expect(await response.json()).toEqual({ ok: true, applied: true });
		expect(emails[0]?.status).toBe("complained");
		expect(contactRow().complained).toBe(true);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBeInstanceOf(Date);
	});

	it("keeps a complaint when a bounce of the same email follows", async () => {
		await sendEvent(signedEvent(COMPLAINT));
		await sendEvent(signedEvent(BOUNCE));
		expect(emails[0]?.status).toBe("complained");
	});

	it("changes nothing for an unknown email, a dry-run row or another event", async () => {
		for (const event of [
			{ type: "email.bounced", data: { email_id: "re_unknown" } },
			{
				type: "email.bounced",
				data: { email_id: "dry-run:resend-b00000000000000000000002.json" },
			},
			{ type: "email.delivered", data: { email_id: "re_sent_1" } },
			{ type: "email.opened", data: { email_id: "re_sent_1" } },
		]) {
			const response = await sendEvent(signedEvent(event));
			expect(await response.json()).toEqual({ ok: true, applied: false });
		}
		expect(writes).toEqual([]);
		expect(emails[0]?.status).toBe("sent");
	});
});

// ---------------------------------------------------------------------------
// Featured checkout
// ---------------------------------------------------------------------------

function checkout(body: Row) {
	return post("/sponsorships/checkout", body);
}

describe("featured checkout", () => {
	it("is off by default, also for a valid link", async () => {
		for (const value of ["", "1", "TRUE", "yes", "on"]) {
			process.env.DEALS_CHECKOUT_ENABLED = value;
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
			});
			expect(response.status).toBe(503);
			expect(((await response.json()) as Row).reason).toBe("disabled");
		}
		expect(createDealSlotCheckout).not.toHaveBeenCalled();
		expect(sponsorships).toEqual([]);
		expect(reads).toEqual([]);
	});

	describe("switched on", () => {
		beforeEach(() => {
			process.env.DEALS_CHECKOUT_ENABLED = "true";
		});

		it("offers the slots in the form context with the configured prices", async () => {
			const response = await post("/deals/submit/context", {
				token: formToken(),
			});
			const body = (await response.json()) as { slots: Row[] };
			expect(body.slots).toEqual([
				{
					slot: "deal-featured",
					name: "Featured deal",
					priceUsd: 29,
					per: "campaign",
				},
				{
					slot: "deal-hero",
					name: "Campaign hero",
					priceUsd: 199,
					per: "campaign",
				},
				{ slot: "deal-pass", name: "Deal Pass", priceUsd: 99, per: "year" },
			]);
		});

		it("needs a valid form link", async () => {
			for (const token of [
				undefined,
				"",
				tampered(formToken()),
				unsubscribeToken(),
				formToken(CONTACT, CAMPAIGN, new Date(Date.now() - 1000)),
			]) {
				const response = await checkout({
					slot: "deal-featured",
					token,
					dealId: DEAL,
				});
				expect([400, 401, 410]).toContain(response.status);
			}
			expect(createDealSlotCheckout).not.toHaveBeenCalled();
			expect(sponsorships).toEqual([]);
		});

		it("starts the checkout for the merchant's own deal, with no price from the request", async () => {
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
				price: 1,
				priceUsd: 1,
				amount: 1,
				productId: "prod_cheap",
				discountId: "disc_100",
				campaignId: OTHER_CAMPAIGN,
				merchantUrl: "https://other.example/",
				successUrl: "https://evil.example/",
			});
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({
				url: "https://checkout.example.test/deal-slot",
			});
			expect(sponsorships).toHaveLength(1);
			const [row] = sponsorships;
			expect(row).toMatchObject({
				slot: "deal-featured",
				status: "pending",
				dealId: DEAL,
				campaignId: CAMPAIGN,
				merchantContactId: CONTACT,
				merchantUrl: "https://www.acme.com/",
				countries: ["SG"],
			});
			expect(createDealSlotCheckout).toHaveBeenCalledTimes(1);
			const [slot, key, successUrl] =
				createDealSlotCheckout.mock.calls[0] ?? [];
			expect(slot).toBe("deal-featured");
			expect(key).toBe(row?.onboardToken as string);
			// The buyer comes back without the form token and without the key.
			expect(successUrl).toBe(
				"https://updatenight.example.test/deals/submit?paid=1"
			);
			expect(createDealSlotCheckout.mock.calls[0]).toHaveLength(3);
		});

		it("answers a deal of another merchant or campaign as not found", async () => {
			for (const dealId of [
				OTHER_MERCHANT_DEAL,
				OTHER_CAMPAIGN_DEAL,
				"d0000000000000000000dead",
			]) {
				const response = await checkout({
					slot: "deal-featured",
					token: formToken(),
					dealId,
				});
				expect(response.status).toBe(404);
			}
			const withoutDeal = await checkout({
				slot: "deal-hero",
				token: formToken(),
			});
			expect(withoutDeal.status).toBe(400);
			expect(createDealSlotCheckout).not.toHaveBeenCalled();
			expect(sponsorships).toEqual([]);
		});

		it("refuses a position the deal already has, and an expired or rejected deal", async () => {
			const [deal] = deals;
			if (!deal) {
				throw new Error("fixture");
			}
			deal.featured = "featured";
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			deal.featured = "none";
			deal.status = "expired";
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			deal.status = "draft";
			deal.rejectedAt = new Date();
			expect(
				(
					await checkout({
						slot: "deal-hero",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			expect(sponsorships).toEqual([]);
		});

		it("refuses a hero when the country has three, counting started checkouts", async () => {
			const hero = (status: string, extra: Row = {}) => ({
				_id: `9${String(nextId++).padStart(23, "0")}`,
				slot: "deal-hero",
				campaignId: CAMPAIGN,
				countries: ["SG"],
				status,
				createdAt: new Date(),
				...extra,
			});
			sponsorships = [hero("active"), hero("active"), hero("pending")];
			const full = await checkout({
				slot: "deal-hero",
				token: formToken(),
				dealId: DEAL,
			});
			expect(full.status).toBe(409);
			expect(((await full.json()) as Row).reason).toBe("full");
			expect(createDealSlotCheckout).not.toHaveBeenCalled();

			// A checkout that was started long ago and never paid holds nothing,
			// and neither does a paid one that could not be given a slot.
			sponsorships = [
				hero("active"),
				hero("active"),
				hero("pending", { createdAt: new Date(Date.now() - 2 * 3_600_000) }),
				hero("active", { dealNote: "Paid, but the hero spots were full." }),
				hero("active", { campaignId: OTHER_CAMPAIGN }),
				hero("active", { countries: ["MY"] }),
			];
			const free = await checkout({
				slot: "deal-hero",
				token: formToken(),
				dealId: DEAL,
			});
			expect(free.status).toBe(200);
		});

		it("sells a Deal Pass without a deal, once", async () => {
			const first = await checkout({ slot: "deal-pass", token: formToken() });
			expect(first.status).toBe(200);
			expect(sponsorships[0]).toMatchObject({
				slot: "deal-pass",
				merchantContactId: CONTACT,
				campaignId: CAMPAIGN,
			});
			expect(sponsorships[0]?.dealId).toBeUndefined();
			contactRow().dealPassUntil = new Date(Date.now() + 30 * DAY);
			const second = await checkout({ slot: "deal-pass", token: formToken() });
			expect(second.status).toBe(409);
		});

		it("removes the waiting row when no checkout could be started", async () => {
			checkoutError = new CheckoutNotConfiguredError("no product");
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
			});
			expect(response.status).toBe(503);
			expect(((await response.json()) as Row).reason).toBe("not_configured");
			expect(sponsorships).toEqual([]);
			checkoutError = new Error("Polar is down");
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(502);
			expect(sponsorships).toEqual([]);
		});
	});

	it("the key of a deal slot row opens no sponsorship setup", async () => {
		sponsorships = [
			{
				_id: "900000000000000000000001",
				slot: "deal-featured",
				status: "active",
				onboardToken: "deal-slot-key",
				dealId: DEAL,
			},
		];
		const response = await post("/sponsorships/onboard", {
			token: "deal-slot-key",
			companyName: "Acme",
			entryId: "e".repeat(24),
		});
		expect(response.status).toBe(404);
		expect(writesTo("Sponsorship")).toEqual([]);
		expect(syncSponsoredEntry).not.toHaveBeenCalled();
	});

	it("keeps deal slot rows out of the public sponsor list", async () => {
		sponsorships = [
			{ _id: "1", slot: "spotlight", status: "active", endsAt: END },
			{ _id: "2", slot: "deal-hero", status: "active", endsAt: END },
			{ _id: "3", slot: "deal-pass", status: "active", endsAt: END },
		];
		const response = await app.request("/sponsorships/active");
		const rows = (await response.json()) as Row[];
		expect(rows.map((row) => row.slot)).toEqual(["spotlight"]);
	});
});
