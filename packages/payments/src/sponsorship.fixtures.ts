import { mock, setSystemTime } from "bun:test";

// Shared stand-ins of sponsorship.test.ts, sponsorship-end.test.ts and
// sponsorship-refunds.test.ts: the settings, Polar, the stored sponsorships and entries, and the events. A test
// file registers resetSponsorships and restoreSponsorships as its hooks.

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	"POLAR_PRODUCT_SPONSOR_PLATINUM",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
	"POLAR_PRODUCT_SPONSOR_STARTER",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

export type Row = Record<string, unknown>;
// Each test file holds its own rows and says here how to read them.
let tables = { entries: (): Row[] => [], sponsorships: (): Row[] => [] };
export function readSponsorshipTables(read: typeof tables) {
	tables = read;
}
export const entryWrites: unknown[][] = [];

function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date)
		) {
			const range = condition as { $gt?: Date; $in?: unknown[]; $lte?: Date };
			if (range.$in) {
				return range.$in.includes(value);
			}
			if (range.$gt) {
				return value instanceof Date && value > range.$gt;
			}
			if (range.$lte) {
				return value instanceof Date && value <= range.$lte;
			}
		}
		return value === condition;
	});
}

function applyUpdate(row: Row, update: Row): void {
	Object.assign(row, (update.$set as Row | undefined) ?? {});
	for (const field of Object.keys((update.$unset as Row | undefined) ?? {})) {
		delete row[field];
	}
}

export const checkoutCreate = mock(async (_input: Row) => ({
	url: "https://checkout.example.test/sponsor",
}));
export const revokeSubscription = mock(async (_input: Row) => ({}));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: async () => ({ result: { items: [] } }) };
	subscriptions = { revoke: revokeSubscription };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Sponsorship: {
		findOne: (filter: Row) => ({
			lean: async () =>
				tables.sponsorships().find((row) => matches(row, filter)) ?? null,
		}),
		find: (filter: Row) => ({
			lean: async () =>
				tables.sponsorships().filter((row) => matches(row, filter)),
		}),
		updateOne: (filter: Row, update: Row, options?: Row) => {
			const sponsorshipRows = tables.sponsorships();
			const row = sponsorshipRows.find((item) => matches(item, filter));
			if (row) {
				applyUpdate(row, update);
				return Promise.resolve({ modifiedCount: 1 });
			}
			if (options?.upsert) {
				sponsorshipRows.push({
					_id: `created-${sponsorshipRows.length}`,
					...filter,
					...(update.$setOnInsert as Row),
				});
			}
			return Promise.resolve({ modifiedCount: 0 });
		},
		updateMany: (filter: Row, update: Row) => {
			const hit = tables.sponsorships().filter((row) => matches(row, filter));
			for (const row of hit) {
				applyUpdate(row, update);
			}
			return Promise.resolve({ modifiedCount: hit.length });
		},
	},
	Entry: {
		updateOne: (filter: Row, update: Row) => {
			entryWrites.push([filter, update]);
			const row = tables.entries().find((item) => item._id === filter._id);
			if (row) {
				applyUpdate(row, update);
			}
			return Promise.resolve({ modifiedCount: row ? 1 : 0 });
		},
	},
	Subscription: {
		findOne: () => ({ lean: () => Promise.resolve(null) }),
		findOneAndUpdate: () => {
			throw new Error("a sponsorship event must never write a plan");
		},
	},
}));

export const payments = await import("./index.ts");

export const NOW = new Date("2026-11-27T12:00:00.000Z");
export const PERIOD_END = "2026-12-27T12:00:00.000Z";
export const DAY = 86_400_000;

export function sponsorship(extra: Row = {}): Row {
	return {
		_id: "sponsorship-1",
		slot: "starter",
		kind: "tool",
		status: "pending",
		onboardToken: "token-1",
		entryId: "entry-1",
		...extra,
	};
}

export function subscriptionEvent(
	type: string,
	data: Row = {},
	metadata: Row = {
		type: "sponsorship",
		slot: "starter",
		onboardToken: "token-1",
	}
) {
	return {
		type,
		timestamp: NOW.toISOString(),
		data: {
			id: "polar-subscription-1",
			status: "active",
			current_period_end: PERIOD_END,
			customer: { email: "sponsor@example.com" },
			product: { id: "starter-product" },
			metadata,
			...data,
		},
	};
}

export function orderEvent(type: string, data: Row = {}, metadata?: Row) {
	return {
		type,
		timestamp: NOW.toISOString(),
		data: {
			id: "polar-order-1",
			status: "paid",
			customer: { email: "sponsor@example.com" },
			product: { id: "spotlight-product" },
			metadata: metadata ?? {
				type: "sponsorship",
				slot: "spotlight",
				onboardToken: "token-1",
			},
			...data,
		},
	};
}

export function storedEntry(): Row {
	return { _id: "entry-1", kind: "tool", sponsored: false };
}

export const entry = () => tables.entries()[0] as Row;
export const row = () => tables.sponsorships()[0] as Row;

export function resetSponsorships() {
	setSystemTime(NOW);
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_SPONSOR_STARTER = "starter-product";
	process.env.POLAR_PRODUCT_SPONSOR_NEWSLETTER = "newsletter-product";
	process.env.POLAR_PRODUCT_SPONSOR_PLATINUM = "platinum-product";
	process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT = "spotlight-product";
	entryWrites.length = 0;
	checkoutCreate.mockClear();
	revokeSubscription.mockClear();
}

export function restoreSponsorships() {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
}
