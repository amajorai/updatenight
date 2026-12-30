import { mock, setSystemTime } from "bun:test";

// Shared stand-ins of referral-rewards.test.ts, referral-payments.test.ts and
// referral-discount.test.ts: the settings, the subscription table, Polar and
// the referral store. A test file registers resetReferrals and
// restoreReferrals as its hooks.

const ENV_KEYS = [
	"BETTER_AUTH_SECRET",
	"BETTER_AUTH_URL",
	"DATABASE_URL",
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_FAST_TRACK",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_SUCCESS_URL",
	"POLAR_WEBHOOK_SECRET",
	"REFERRAL_DISCOUNT_ID",
	"REFERRAL_REWARDS_ENABLED",
	"SKIP_ENV_VALIDATION",
] as const;
const originalEnv = new Map<string, string | undefined>(
	ENV_KEYS.map((key) => [key, process.env[key]])
);

process.env.BETTER_AUTH_SECRET ??=
	"referral-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
// Never opened: every database call in this file goes to the stand-ins below.
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27018/updatenight-referral-tests";
process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";
process.env.SKIP_ENV_VALIDATION = "1";

export const REFERRER = "64f0c0ffee0ddba11c0ffee1";
export const FRIEND = "64f0c0ffee0ddba11c0ffee2";
export const STRANGER = "64f0c0ffee0ddba11c0ffee3";
const CODE = "abcd2345";
// Outside the Black Friday and Cyber Monday windows, so no seasonal discount
// takes part in these checkouts.
export const NOW = new Date("2026-08-10T08:00:00.000Z");
const DAY = 86_400_000;
export const at = (days: number) => new Date(NOW.getTime() + days * DAY);

// When a stand-in fails. A test file that makes one fail says here how to ask.
const failing = { planWrite: () => false, store: () => false };
export function failWhen(checks: Partial<typeof failing>) {
	Object.assign(failing, checks);
}

// --- stand-in for the subscription table -----------------------------------

export interface PlanRow {
	_id: string;
	currentPeriodEnd?: Date | null;
	expiresAt?: Date | null;
	polarId?: string;
	status: string;
	tier: string;
	updatedAt: Date;
	userId: string;
}

export const plans = new Map<string, PlanRow>();
export let planWrites = 0;

function matches(row: PlanRow, filter: Record<string, unknown>): boolean {
	if (filter._id !== undefined && filter._id !== row._id) {
		return false;
	}
	const updatedAt = filter.updatedAt;
	return !(
		updatedAt instanceof Date && updatedAt.getTime() !== row.updatedAt.getTime()
	);
}

function writePlanRow(userId: string, fields: Record<string, unknown>): void {
	if (failing.planWrite()) {
		throw new Error("plan write failed");
	}
	planWrites += 1;
	const before = plans.get(userId);
	plans.set(userId, {
		_id: before?._id ?? `plan-${userId}`,
		tier: "free",
		status: "active",
		...before,
		...fields,
		userId,
		updatedAt: new Date(planWrites),
	} as PlanRow);
}

const Subscription = {
	findOne: (filter: { userId: string }) => ({
		lean: () => {
			const row = plans.get(filter.userId);
			return Promise.resolve(row ? { ...row } : null);
		},
	}),
	findOneAndUpdate: (
		filter: Record<string, unknown> & { userId: string },
		update: Record<string, unknown>,
		options?: { upsert?: boolean }
	) => {
		const before = plans.get(filter.userId);
		if (before ? !matches(before, filter) : !options?.upsert) {
			return Promise.resolve(null);
		}
		const fields = (update.$set ?? update) as Record<string, unknown>;
		const snapshot = before ? { ...before } : null;
		try {
			writePlanRow(filter.userId, fields);
		} catch (error) {
			return Promise.reject(error);
		}
		return Promise.resolve(snapshot);
	},
	create: (document: Record<string, unknown> & { userId: string }) => {
		if (plans.has(document.userId)) {
			return Promise.reject(
				Object.assign(new Error("duplicate"), { code: 11_000 })
			);
		}
		try {
			writePlanRow(document.userId, document);
		} catch (error) {
			return Promise.reject(error);
		}
		return Promise.resolve(document);
	},
};

// --- stand-ins for Polar and the referral store ----------------------------

export const checkoutCreate = mock((_input: Record<string, unknown>) =>
	Promise.resolve({ url: "https://checkout.example.test/session" })
);
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = {
		list: () => Promise.resolve([{ result: { items: [] } }]),
		create: () => Promise.resolve({ id: "unused" }),
		update: () => Promise.resolve({ id: "unused" }),
	};
	subscriptions = { list: async () => [{ result: { items: [] } }] };
}

const referralRules = await import("@updatenight/db/referrals");
const { memoryReferralStore } = await import(
	"@updatenight/db/referral-memory-store"
);
export let store = memoryReferralStore();

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	...referralRules,
	mongoReferralStore: () => {
		if (failing.store()) {
			throw new Error("database is down");
		}
		return store;
	},
	Subscription,
	// No order in this file belongs to a sponsorship.
	Sponsorship: {
		findOne: () => ({ lean: () => Promise.resolve(null) }),
	},
}));

export const payments = await import("./index.ts");
export const { noteReferralOrder, referralDiscountFor } = await import(
	"./referral-rewards.ts"
);

export function seedReferral(
	status: "pending" | "qualified" | "rejected",
	qualifiedAt?: Date
): string {
	store.referrals.push({
		id: "referral-a",
		referrerUserId: REFERRER,
		referredUserId: FRIEND,
		code: CODE,
		source: "invite",
		status,
		orderId: qualifiedAt ? "order-1" : undefined,
		qualifiedAt,
		createdAt: at(-40),
	});
	return "referral-a";
}

export const referral = () => store.referrals[0];

export function resetReferrals() {
	setSystemTime(NOW);
	store = memoryReferralStore([
		{ id: REFERRER, email: "ada@example.com", createdAt: at(-200) },
		{ id: FRIEND, email: "maya@example.com", createdAt: at(-40) },
		{ id: STRANGER, email: "noor@example.com", createdAt: at(-40) },
	]);
	store.codes.push({ userId: REFERRER, code: CODE });
	plans.clear();
	planWrites = 0;
	checkoutCreate.mockClear();
	process.env.REFERRAL_REWARDS_ENABLED = "true";
	process.env.REFERRAL_DISCOUNT_ID = "discount-referral";
}

export function restoreReferrals() {
	for (const [key, value] of originalEnv) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
}
