// The set-up the deals-owner tests share: in-memory models, a fake checkout,
// the app and the signed links. Each test file registers resetDealsOwner,
// expectNothingSecretLogged and restoreDealsOwner as its hooks.
import { expect, mock, spyOn } from "bun:test";
import {
	signDealFormToken,
	signUnsubscribeToken,
} from "@updatenight/db/deal-tokens";
import { buildDealDocument, DealInputError } from "@updatenight/db/deals";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import {
	applyUpdate,
	budgetCollection,
	budgets,
	matches,
	query,
	type Row,
} from "./deals-owner.memory.fixtures.ts";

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

export const TOKEN_SECRET = "route-test-secret-0123456789-abcdefghij";
const KEYS = { current: TOKEN_SECRET };
export const WEBHOOK_KEY = Buffer.from(
	"email-events-route-test-key-0123456789"
);
const WEBHOOK_SECRET = `whsec_${WEBHOOK_KEY.toString("base64")}`;

export const CONTACT = "a00000000000000000000001";
export const OTHER_CONTACT = "a00000000000000000000002";
export const CAMPAIGN = "c00000000000000000000001";
export const OTHER_CAMPAIGN = "c00000000000000000000002";
export const DEAL = "d00000000000000000000001";
export const OTHER_MERCHANT_DEAL = "d00000000000000000000002";
export const OTHER_CAMPAIGN_DEAL = "d00000000000000000000003";
export const DAY = 86_400_000;
export const START = new Date(Date.now() + 5 * DAY);
export const END = new Date(Date.now() + 6 * DAY);

// ---------------------------------------------------------------------------
// An in-memory stand-in for the models the routes use
// ---------------------------------------------------------------------------

export let contacts: Row[] = [];
export let campaigns: Row[] = [];
export let deals: Row[] = [];
export let emails: Row[] = [];
export let sponsorships: Row[] = [];
export let writes: { filter: Row; model: string; update: Row }[] = [];
export let reads: string[] = [];
export let createdDeals: Row[] = [];
// Values a test may set. resetDealsOwner puts them back before each test.
export const stubs = {
	checkoutError: null as Error | null,
	duplicateDeal: false,
	nextId: 1,
};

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
		updateMany: (filter: Row, update: Row) => {
			writes.push({ model: name, filter, update });
			const found = rows().filter((item) => matches(item, filter));
			for (const row of found) {
				applyUpdate(row, update);
			}
			return Promise.resolve({
				matchedCount: found.length,
				modifiedCount: found.length,
			});
		},
		findOneAndUpdate: (filter: Row, update: Row) => {
			writes.push({ model: name, filter, update });
			return Promise.resolve(null);
		},
		create: (doc: Row) => {
			const row = {
				_id: `f${String(stubs.nextId++).padStart(23, "0")}`,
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

export class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
export const createDealSlotCheckout = mock(
	(_slot: string, _key: string, _successUrl: string) =>
		stubs.checkoutError
			? Promise.reject(stubs.checkoutError)
			: Promise.resolve({ url: "https://checkout.example.test/deal-slot" })
);
export const syncSponsoredEntry = mock(async (_entryId: unknown) => undefined);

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
		if (stubs.duplicateDeal) {
			return Promise.resolve({
				created: false,
				id: DEAL,
				rejected: false,
				status: "draft",
			});
		}
		const id = `e${String(stubs.nextId++).padStart(23, "0")}`;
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

export const app = new Hono<AppEnv>();
app.route("/deals", dealsOwner);
app.route("/sponsorships", sponsorshipRoutes);

// ---------------------------------------------------------------------------
// Fixtures and helpers
// ---------------------------------------------------------------------------

export function formToken(
	contactId = CONTACT,
	campaignId = CAMPAIGN,
	expiresAt = END
) {
	return signDealFormToken(KEYS, { contactId, campaignId, expiresAt });
}

export function unsubscribeToken(contactId = CONTACT) {
	return signUnsubscribeToken(KEYS, { contactId });
}

/** The token with its contact id replaced; the signature no longer fits. */
export function tampered(token: string): string {
	const fields = token.split(".");
	fields[2] = OTHER_CONTACT;
	return fields.join(".");
}

export function validBody(overrides: Row = {}): Row {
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

export function post(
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

export function contactRow(id = CONTACT): Row {
	const row = contacts.find((item) => item._id === id);
	if (!row) {
		throw new Error(`no contact ${id}`);
	}
	return row;
}

export function writesTo(name: string) {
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

export function resetDealsOwner() {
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
	stubs.duplicateDeal = false;
	stubs.checkoutError = null;
	budgets.clear();
	createDealSlotCheckout.mockClear();
	for (const spy of logSpies) {
		spy.mockClear();
	}
}

export function expectNothingSecretLogged() {
	// No handler may log a token or a secret, whatever the test did.
	const output = logged();
	expect(output).not.toContain(TOKEN_SECRET);
	expect(output).not.toContain(WEBHOOK_SECRET);
	expect(output).not.toContain("v1.f.");
	expect(output).not.toContain("v1.u.");
}

export function restoreDealsOwner() {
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
}
