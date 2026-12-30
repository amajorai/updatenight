import { mock, setSystemTime } from "bun:test";

// Shared stand-ins of index.test.ts, held-plans.test.ts and checkouts.test.ts:
// the settings, Polar and the stored subscription. A test file registers
// resetPlanPayments and restorePlanPayments as its hooks.

const originalEnv = {
	betterAuthSecret: process.env.BETTER_AUTH_SECRET,
	betterAuthUrl: process.env.BETTER_AUTH_URL,
	databaseUrl: process.env.DATABASE_URL,
	polarAccessToken: process.env.POLAR_ACCESS_TOKEN,
	polarProduct: process.env.POLAR_PRODUCT_PROJECT_PACK,
	polarProductLifetime: process.env.POLAR_PRODUCT_LIFETIME,
	polarProductPro: process.env.POLAR_PRODUCT_PRO,
	polarProductProMonthly: process.env.POLAR_PRODUCT_PRO_MONTHLY,
	polarProductSponsorStarter: process.env.POLAR_PRODUCT_SPONSOR_STARTER,
	polarProductStudio: process.env.POLAR_PRODUCT_STUDIO,
	polarProductStudioMonthly: process.env.POLAR_PRODUCT_STUDIO_MONTHLY,
	polarProductTeam: process.env.POLAR_PRODUCT_TEAM,
	polarSuccessUrl: process.env.POLAR_SUCCESS_URL,
	skipValidation: process.env.SKIP_ENV_VALIDATION,
};

process.env.BETTER_AUTH_SECRET ??=
	"payments-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27018/updatenight-payment-tests";
process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
process.env.POLAR_PRODUCT_SPONSOR_STARTER = "sponsor-starter-product";
// Still configured for existing subscribers, and never for sale.
process.env.POLAR_PRODUCT_STUDIO = "studio-yearly-product";
process.env.POLAR_PRODUCT_STUDIO_MONTHLY = "studio-monthly-product";
process.env.POLAR_PRODUCT_TEAM = "team-product";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";
process.env.SKIP_ENV_VALIDATION = "1";

export const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/project-pack",
}));
// The stored subscription of the user an event is about. A test file that
// stores one says here how to read it.
let storedSubscription: () => Record<string, unknown> | null = () => null;
export function readStoredSubscription(read: typeof storedSubscription) {
	storedSubscription = read;
}
export const subscriptionUpdate = mock(
	async (_filter: unknown, _update: unknown, _options?: unknown) =>
		storedSubscription()
);
const subscriptionFind = mock((_filter: unknown) => ({
	lean: async () => storedSubscription(),
}));

const seasonalDiscount = {
	id: "discount-seasonal",
	code: "BF30",
	type: "percentage",
	duration: "once",
	basisPoints: 3000,
	startsAt: new Date("2026-11-26T10:00:00.000Z"),
	endsAt: new Date("2026-11-30T12:00:00.000Z"),
	products: [
		{ id: "lifetime-product" },
		{ id: "pro-monthly-product" },
		{ id: "studio-monthly-product" },
		{ id: "sponsor-starter-product" },
	],
};
// The SDK returns pages that are read with `for await`; an array serves.
export const discountList = mock((_request: Record<string, unknown>) =>
	Promise.resolve([{ result: { items: [seasonalDiscount] } }])
);
export const discountCreate = mock(async (_input: Record<string, unknown>) => ({
	id: "discount-created",
}));
export const discountUpdate = mock(async (_input: Record<string, unknown>) => ({
	id: "discount-seasonal",
}));

// The options each Polar client was made with.
export const polarOptions: Record<string, unknown>[] = [];
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = {
		list: discountList,
		create: discountCreate,
		update: discountUpdate,
	};
	// The buyer has no other subscription at Polar.
	subscriptions = { list: async () => [{ result: { items: [] } }] };
	constructor(options: Record<string, unknown>) {
		polarOptions.push(options);
	}
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: {
		findOne: subscriptionFind,
		findOneAndUpdate: subscriptionUpdate,
	},
}));

export const payments = await import("./index.ts");

// An ordinary day, outside the Black Friday and Cyber Monday windows. Every
// test starts here, so the file does not depend on the day it runs.
export const ORDINARY_DAY = new Date("2026-10-15T15:00:00.000Z");
const { resetSeasonalDiscountCache } = await import("./seasonal-discounts.ts");

export function resetPlanPayments() {
	setSystemTime(ORDINARY_DAY);
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	checkoutCreate.mockClear();
	subscriptionUpdate.mockClear();
	subscriptionFind.mockClear();
	discountList.mockClear();
	discountCreate.mockClear();
	discountUpdate.mockClear();
	resetSeasonalDiscountCache();
}

export function restorePlanPayments() {
	const restore = (key: string, value: string | undefined) => {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	};
	restore("BETTER_AUTH_SECRET", originalEnv.betterAuthSecret);
	restore("BETTER_AUTH_URL", originalEnv.betterAuthUrl);
	restore("DATABASE_URL", originalEnv.databaseUrl);
	restore("POLAR_ACCESS_TOKEN", originalEnv.polarAccessToken);
	restore("POLAR_PRODUCT_PROJECT_PACK", originalEnv.polarProduct);
	restore("POLAR_PRODUCT_LIFETIME", originalEnv.polarProductLifetime);
	restore("POLAR_PRODUCT_PRO", originalEnv.polarProductPro);
	restore("POLAR_PRODUCT_PRO_MONTHLY", originalEnv.polarProductProMonthly);
	restore(
		"POLAR_PRODUCT_SPONSOR_STARTER",
		originalEnv.polarProductSponsorStarter
	);
	restore("POLAR_PRODUCT_STUDIO", originalEnv.polarProductStudio);
	restore(
		"POLAR_PRODUCT_STUDIO_MONTHLY",
		originalEnv.polarProductStudioMonthly
	);
	restore("POLAR_PRODUCT_TEAM", originalEnv.polarProductTeam);
	restore("POLAR_SUCCESS_URL", originalEnv.polarSuccessUrl);
	restore("SKIP_ENV_VALIDATION", originalEnv.skipValidation);
}
