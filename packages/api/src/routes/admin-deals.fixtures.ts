// The fake database models, the app and the rows the admin-deals tests share.
// Each test file registers resetAdminDeals as its beforeEach hook.
import { mock } from "bun:test";
import {
	buildDealDocument,
	campaignSchedule,
	DealInputError,
	normalizeDealCountries,
} from "@updatenight/db/deals";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

export type Row = Record<string, unknown> & { _id: string };

export const CAMPAIGN_ID = "c00000000000000000000001";
export const DEAL_ID = "d00000000000000000000001";

let campaigns: Row[] = [];
export let deals: Row[] = [];
export let lastDealUpdate: Record<string, unknown> | undefined;
export let lastCampaignSet: Record<string, unknown> | undefined;
export let lastDealFilter: Record<string, unknown> | undefined;
export let createDealCalls: unknown[] = [];
export let contacts: Row[] = [];
export let lastContactFilter: Record<string, unknown> | undefined;
export let contactUpdates: { filter: Row; update: { $set: Row } }[] = [];
export const CONTACT_ID = "e00000000000000000000001";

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
export const { campaignDatesError, planDealPatch } = routes;

// The real API sets the user from the session; here a header picks the role.
export const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set("user", role ? { id: "u1", email: "admin@example.com", role } : null);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/", routes.adminDeals);

export function call(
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

export function storedDeal(fields: Partial<Row> = {}): Row {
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

export function resetAdminDeals() {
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
}
