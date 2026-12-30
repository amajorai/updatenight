import { mock } from "bun:test";

// Shared stand-ins of deal-slots.test.ts and deal-slot-positions.test.ts: the
// settings, Polar, the tables a paid position touches, and the paid event. A
// test file registers resetDealSlots and restoreDealSlots as its hooks.

const KEYS = [
	"DEALS_CHECKOUT_ENABLED",
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_DEAL_FEATURED",
	"POLAR_PRODUCT_DEAL_HERO",
	"POLAR_PRODUCT_DEAL_PASS",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

export type Row = Record<string, unknown>;

export const CONTACT = "a00000000000000000000001";
export const CAMPAIGN = "c00000000000000000000001";
export const DEAL = "d00000000000000000000001";
export const OTHER_DEAL = "d00000000000000000000002";
export const SLOT_ROW = "500000000000000000000001";
export const DAY = 86_400_000;
export const NOW = Date.now();
export const CAMPAIGN_END = new Date(NOW + 6 * DAY);
export const FEATURED_PRODUCT = "prod_deal_featured";
export const HERO_PRODUCT = "prod_deal_hero";
export const PASS_PRODUCT = "prod_deal_pass";

interface Write {
	filter: Row;
	model: string;
	update: Row;
}
// Each test file holds its own rows and says here how to read them.
let tables = {
	contacts: (): Row[] => [],
	deals: (): Row[] => [],
	sponsorships: (): Row[] => [],
	writes: (): Write[] => [],
};
export function readDealTables(read: typeof tables) {
	tables = read;
}
let campaigns: Row[] = [];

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
	for (const field of Object.keys((update.$unset as Row | undefined) ?? {})) {
		delete row[field];
	}
	for (const [field, value] of Object.entries(
		(update.$max as Row | undefined) ?? {}
	)) {
		const current = row[field];
		if (!(current instanceof Date) || current < (value as Date)) {
			row[field] = value;
		}
	}
}

function query<T>(read: () => T) {
	const chain = {
		select: () => chain,
		lean: () => Promise.resolve(read()),
	};
	return chain;
}

function model(name: string, rows: () => Row[]) {
	const update = (filter: Row, change: Row, many: boolean) => {
		tables.writes().push({ model: name, filter, update: change });
		const hit = rows().filter((row) => matches(row, filter));
		const targets = many ? hit : hit.slice(0, 1);
		for (const row of targets) {
			applyUpdate(row, change);
		}
		return Promise.resolve({
			matchedCount: targets.length,
			modifiedCount: targets.length,
		});
	};
	return {
		findById: (id: unknown) =>
			query(() => rows().find((row) => String(row._id) === String(id)) ?? null),
		findOne: (filter: Row) =>
			query(() => rows().find((row) => matches(row, filter)) ?? null),
		find: (filter: Row) =>
			query(() => rows().filter((row) => matches(row, filter))),
		updateOne: (filter: Row, change: Row) => update(filter, change, false),
		updateMany: (filter: Row, change: Row) => update(filter, change, true),
	};
}

export const checkoutCreate = mock(async (_input: Row) => ({
	url: "https://checkout.example.test/deal-slot",
}));
export const discountList = mock(async () => ({ result: { items: [] } }));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: discountList };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Sponsorship: model("Sponsorship", () => tables.sponsorships()),
	Deal: model("Deal", () => tables.deals()),
	Campaign: model("Campaign", () => campaigns),
	MerchantContact: model("MerchantContact", () => tables.contacts()),
	Entry: model("Entry", () => []),
}));

export const {
	applyVerifiedPolarEvent,
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createDealSlotCheckout,
} = await import("./index.ts");
export const { applyDealSlotPaid } = await import("./deal-slots.ts");

export function slotRow(overrides: Row = {}): Row {
	return {
		_id: SLOT_ROW,
		slot: "deal-featured",
		status: "pending",
		onboardToken: "key-1",
		dealId: DEAL,
		campaignId: CAMPAIGN,
		merchantContactId: CONTACT,
		merchantUrl: "https://www.acme.com/",
		countries: ["SG"],
		...overrides,
	};
}

export function paidEvent(overrides: Row = {}, metadata: Row = {}) {
	return {
		type: "order.paid",
		data: {
			id: "order_1",
			status: "paid",
			product_id: FEATURED_PRODUCT,
			customer: { email: "buyer@acme.com" },
			metadata: {
				type: "deal-slot",
				slot: "deal-featured",
				onboardToken: "key-1",
				...metadata,
			},
			...overrides,
		},
	};
}

export function deal(id = DEAL): Row {
	const row = tables.deals().find((item) => item._id === id);
	if (!row) {
		throw new Error(`no deal ${id}`);
	}
	return row;
}

export function writesTo(name: string) {
	return tables.writes().filter((write) => write.model === name);
}

export function dealRows(): Row[] {
	return [
		{
			_id: DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://www.acme.com/",
			status: "draft",
			featured: "none",
			countries: ["SG"],
			endsAt: CAMPAIGN_END,
		},
		{
			_id: OTHER_DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://other.example/",
			status: "published",
			featured: "none",
			countries: ["SG"],
			endsAt: CAMPAIGN_END,
		},
	];
}

export function contactRow(): Row {
	return { _id: CONTACT, email: "deals@acme.com", optedOut: false };
}

export function resetDealSlots() {
	process.env.DEALS_CHECKOUT_ENABLED = "true";
	process.env.POLAR_ACCESS_TOKEN = "polar-test-token";
	process.env.POLAR_PRODUCT_DEAL_FEATURED = FEATURED_PRODUCT;
	process.env.POLAR_PRODUCT_DEAL_HERO = HERO_PRODUCT;
	process.env.POLAR_PRODUCT_DEAL_PASS = PASS_PRODUCT;
	process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT = "prod_spotlight";
	campaigns = [{ _id: CAMPAIGN, endsAt: CAMPAIGN_END }];
	checkoutCreate.mockClear();
	discountList.mockClear();
}

export function restoreDealSlots() {
	for (const key of KEYS) {
		const value = original[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
}
