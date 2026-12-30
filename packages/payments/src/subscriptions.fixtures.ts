import { mock, setSystemTime } from "bun:test";

// Shared stand-ins of subscriptions.test.ts and paying-account.test.ts. Polar,
// the database and the mail package are stubs; the clock is fixed. A test file
// registers resetSubscriptions and restoreSubscriptions as its hooks.

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_PRODUCT_PROJECT_PACK",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

export const NOW = new Date("2026-10-15T15:00:00.000Z");
export const DAY = 86_400_000;
export const PERIOD_END = "2026-11-10T00:00:00.000Z";

export type Row = Record<string, unknown>;

export const revoke = mock(async (_request: { id: string }) => ({}));
// The subscriptions Polar holds for the buyer. The SDK returns pages that are
// read with `for await`; an array serves.
export const polarSubscriptions: Row[] = [];
export const listSubscriptions = mock((_request: Row) =>
	Promise.resolve([{ result: { items: polarSubscriptions } }])
);
export const updateSubscription = mock(async (_request: Row) => ({}));
class TestPolar {
	subscriptions = {
		list: listSubscriptions,
		revoke,
		update: updateSubscription,
	};
}

export const buyer: Row = {
	id: "user-1",
	email: "ada@example.com",
	name: "Ada",
};
// What the database holds. A test file that stores something else says here
// how to read it.
const stored = {
	account: (): Row | null => buyer,
	// The document `Subscription.findOne({ userId, status: "active" })` gives.
	activeDocument: (): Row | null => null,
	// What the row was before a write, as findOneAndUpdate returns it.
	rowBeforeWrite: (): Row | null => null,
	// The row `Subscription.findOne({ userId }).lean()` gives.
	storedPlan: (): Row | null => null,
};
export function readStored(read: Partial<typeof stored>) {
	Object.assign(stored, read);
}
export const planReads: Row[] = [];
export const planWrites: { filter: Row; update: Row }[] = [];
export const accountReads: Row[] = [];
export const sendFoundingThankYou = mock(async (_to: Row) => undefined);

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: {
		findOne: (filter: Row) => {
			planReads.push(filter);
			if ("status" in filter) {
				return Promise.resolve(stored.activeDocument());
			}
			return { lean: async () => stored.storedPlan() };
		},
		findOneAndUpdate: (filter: Row, update: Row) => {
			planWrites.push({ filter, update });
			return Promise.resolve(stored.rowBeforeWrite());
		},
	},
	// An account is found by its _id: better-auth stores no `id` field.
	User: {
		findById: (id: string) => {
			accountReads.push({ id });
			return { select: () => ({ lean: async () => stored.account() }) };
		},
	},
}));
mock.module("@updatenight/email", () => ({ sendFoundingThankYou }));

export const payments = await import("./index.ts");

export function resetSubscriptions() {
	setSystemTime(NOW);
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	planReads.length = 0;
	planWrites.length = 0;
	accountReads.length = 0;
	revoke.mockClear();
	polarSubscriptions.length = 0;
	listSubscriptions.mockClear();
	updateSubscription.mockClear();
	sendFoundingThankYou.mockClear();
}

export function restoreSubscriptions() {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
}
