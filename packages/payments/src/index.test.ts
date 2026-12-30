import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";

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

const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/project-pack",
}));
// The stored subscription of the user an event is about.
let storedSubscription: Record<string, unknown> | null = null;
const subscriptionUpdate = mock(
	async (_filter: unknown, _update: unknown, _options?: unknown) =>
		storedSubscription
);
const subscriptionFind = mock((_filter: unknown) => ({
	lean: async () => storedSubscription,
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
const discountList = mock((_request: Record<string, unknown>) =>
	Promise.resolve([{ result: { items: [seasonalDiscount] } }])
);
const discountCreate = mock(async (_input: Record<string, unknown>) => ({
	id: "discount-created",
}));
const discountUpdate = mock(async (_input: Record<string, unknown>) => ({
	id: "discount-seasonal",
}));

// The options each Polar client was made with.
const polarOptions: Record<string, unknown>[] = [];
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = {
		list: discountList,
		create: discountCreate,
		update: discountUpdate,
	};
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

const payments = await import("./index.ts");

// An ordinary day, outside the Black Friday and Cyber Monday windows. Every
// test starts here, so the file does not depend on the day it runs.
const ORDINARY_DAY = new Date("2026-10-15T15:00:00.000Z");
const { resetSeasonalDiscountCache } = await import("./seasonal-discounts.ts");

beforeEach(() => {
	setSystemTime(ORDINARY_DAY);
	storedSubscription = null;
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
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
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
});

// POLAR_SANDBOX picks the server for this package and for the Better Auth
// plugin in packages/auth alike (packages/config/src/polar.ts).
describe("the Polar server of the billing routes", () => {
	const saved = {
		nodeEnv: process.env.NODE_ENV,
		sandbox: process.env.POLAR_SANDBOX,
	};
	const restore = (key: string, value: string | undefined) => {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	};
	const serverFor = async (
		nodeEnv: string | undefined,
		sandbox: string | undefined
	) => {
		restore("NODE_ENV", nodeEnv);
		restore("POLAR_SANDBOX", sandbox);
		polarOptions.length = 0;
		await payments.createCheckout("user-1", "pro", "yearly");
		return polarOptions.map((options) => options.server);
	};

	afterEach(() => {
		restore("NODE_ENV", saved.nodeEnv);
		restore("POLAR_SANDBOX", saved.sandbox);
	});

	it("talks to live Polar in production with the settings it has today", async () => {
		expect(await serverFor("production", "false")).toEqual(["production"]);
		expect(await serverFor("production", undefined)).toEqual(["production"]);
	});

	it("follows POLAR_SANDBOX whatever NODE_ENV says", async () => {
		expect(await serverFor("production", "true")).toEqual(["sandbox"]);
		expect(await serverFor("development", "true")).toEqual(["sandbox"]);
		expect(await serverFor("development", "false")).toEqual(["production"]);
	});

	it("never reaches live Polar outside production without POLAR_SANDBOX", async () => {
		expect(await serverFor("development", undefined)).toEqual(["sandbox"]);
		expect(await serverFor("test", undefined)).toEqual(["sandbox"]);
		expect(await serverFor(undefined, undefined)).toEqual(["sandbox"]);
	});
});

describe("plans that can be checked out", () => {
	it("sells Pro monthly, Pro yearly and Lifetime from the server's product ids", async () => {
		await payments.createCheckout("user-1", "pro", "monthly");
		await payments.createCheckout("user-1", "pro", "yearly");
		await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate.mock.calls.map(([input]) => input.products)).toEqual([
			["pro-monthly-product"],
			["pro-yearly-product"],
			["lifetime-product"],
		]);
		for (const [input] of checkoutCreate.mock.calls) {
			expect(input.externalCustomerId).toBe("user-1");
			// The paying account, so the plan reaches it even when Polar puts
			// the order on an older customer of the same email.
			expect(input.metadata).toEqual({ userId: "user-1" });
		}
	});

	it("does not sell Studio, Team or anything else, although their products are configured", async () => {
		for (const tier of [
			"studio",
			"team",
			"free",
			"project-pack",
			"enterprise",
			"PRO",
			"__proto__",
			"constructor",
			"",
		]) {
			for (const period of ["monthly", "yearly"] as const) {
				await expect(
					payments.createCheckout("user-1", tier, period)
				).rejects.toBeInstanceOf(payments.CheckoutNotAvailableError);
			}
		}
		await expect(
			payments.createCheckout("user-1", "lifetime", "monthly")
		).rejects.toBeInstanceOf(payments.CheckoutNotAvailableError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("answers not configured without calling Polar when a product id is missing", async () => {
		for (const blank of [undefined, "", "   "]) {
			if (blank === undefined) {
				delete process.env.POLAR_PRODUCT_PRO;
			} else {
				process.env.POLAR_PRODUCT_PRO = blank;
			}
			await expect(
				payments.createCheckout("user-1", "pro", "yearly")
			).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		}
		expect(checkoutCreate).not.toHaveBeenCalled();
		expect(discountList).not.toHaveBeenCalled();
	});

	it("answers not configured without calling Polar when there is no access token", async () => {
		delete process.env.POLAR_ACCESS_TOKEN;

		await expect(
			payments.createCheckout("user-1", "pro", "yearly")
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		await expect(
			payments.createSponsorshipCheckout(
				"starter",
				"onboard-1",
				"http://localhost:3001/sponsorships/onboard"
			)
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});
});

describe("Project Pack payments", () => {
	it("grants a deterministic 30-day Pro entitlement after an order is paid", async () => {
		const paidAt = "2026-09-25T00:00:00.000Z";
		// Signature checks live in handleWebhook; these cases cover how an
		// already verified event is applied.
		const event = {
			type: "order.paid",
			timestamp: paidAt,
			data: {
				created_at: "2026-09-24T00:00:00.000Z",
				customer: { external_id: "user-1" },
				id: "order-1",
				metadata: { type: "project-pack", userId: "user-1" },
				paid_at: paidAt,
			},
		};

		await payments.applyVerifiedPolarEvent(event);
		await payments.applyVerifiedPolarEvent(event);

		const entitlement = {
			userId: "user-1",
			tier: "pro",
			status: "active",
			polarId: "order-1",
			currentPeriodEnd: new Date("2026-10-25T00:00:00.000Z"),
			expiresAt: new Date("2026-10-25T00:00:00.000Z"),
		};
		expect(subscriptionUpdate).toHaveBeenCalledTimes(2);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			1,
			{ userId: "user-1", refundedOrderIds: { $ne: "order-1" } },
			entitlement,
			{ upsert: true }
		);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			2,
			{ userId: "user-1", refundedOrderIds: { $ne: "order-1" } },
			entitlement,
			{ upsert: true }
		);
	});

	it("uses the external customer ID on Polar subscription events", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "subscription.created",
			data: {
				id: "subscription-1",
				status: "active",
				customer: { external_id: "user-2" },
				product: { metadata: { tier: "studio" } },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-2" },
			expect.objectContaining({ tier: "studio", status: "active" }),
			{ upsert: true }
		);
	});

	it("does not grant a pack for an order of another product", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "order.paid",
			timestamp: "2026-09-25T00:00:00.000Z",
			data: {
				id: "order-cheap",
				status: "paid",
				customer: { external_id: "user-1" },
				// Checkout metadata alone does not make an order a pack.
				metadata: { type: "project-pack", userId: "user-1" },
				paid_at: "2026-09-25T00:00:00.000Z",
				product: { id: "some-cheaper-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("does not grant a pack before the order is paid", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "order.created",
			data: {
				id: "order-1",
				metadata: { type: "project-pack", userId: "user-1" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});
});

describe("plan of a subscription event", () => {
	it("takes the plan from a configured product id before the metadata", async () => {
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "subscription-2",
				status: "active",
				customer: { external_id: "user-2" },
				product: { id: "studio-monthly-product", metadata: { tier: "pro" } },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-2" },
			expect.objectContaining({ tier: "studio", status: "active" }),
			{ upsert: true }
		);
	});

	it("keeps existing Studio and Team subscribers on their plan at renewal", async () => {
		for (const [productId, tier] of [
			["studio-yearly-product", "studio"],
			["team-product", "team"],
		]) {
			subscriptionUpdate.mockClear();
			await payments.applyVerifiedPolarEvent({
				type: "subscription.updated",
				data: {
					id: "subscription-legacy",
					status: "active",
					current_period_end: "2026-12-27T00:00:00.000Z",
					customer: { external_id: "user-3" },
					product: { id: productId },
				},
			});

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-3" },
				expect.objectContaining({
					tier,
					status: "active",
					currentPeriodEnd: new Date("2026-12-27T00:00:00.000Z"),
				}),
				{ upsert: true }
			);
		}
	});

	it("gives no plan for a product that is not one of the plans", async () => {
		for (const product of [
			undefined,
			{},
			{ id: "product-of-another-site" },
			{ id: "product-of-another-site", metadata: {} },
			{ id: "product-of-another-site", metadata: { tier: "enterprise" } },
			{ id: "product-of-another-site", metadata: { tier: "free" } },
			{ id: "sponsor-starter-product" },
		]) {
			await payments.applyVerifiedPolarEvent({
				type: "subscription.created",
				data: {
					id: "subscription-other",
					status: "active",
					customer: { external_id: "user-4" },
					product,
				},
			});
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});
});

describe("Lifetime purchase", () => {
	const paidOrder = {
		type: "order.paid",
		timestamp: "2026-11-27T12:00:00.000Z",
		data: {
			id: "order-lifetime",
			status: "paid",
			customer: { external_id: "user-5" },
			product: { id: "lifetime-product" },
		},
	};
	const lifetime = {
		userId: "user-5",
		tier: "lifetime",
		status: "active",
		polarId: "order-lifetime",
		currentPeriodEnd: null,
		expiresAt: null,
	};

	it("grants Lifetime for a paid order of the lifetime product and clears old end dates", async () => {
		await payments.applyVerifiedPolarEvent(paidOrder);

		expect(subscriptionUpdate).toHaveBeenCalledTimes(1);
		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-5", refundedOrderIds: { $ne: "order-lifetime" } },
			lifetime,
			{ upsert: true }
		);
	});

	it("writes the same row when the event is delivered again", async () => {
		await payments.applyVerifiedPolarEvent(paidOrder);
		storedSubscription = lifetime;
		await payments.applyVerifiedPolarEvent(paidOrder);

		expect(subscriptionUpdate).toHaveBeenCalledTimes(2);
		expect(subscriptionUpdate.mock.calls[1]).toEqual(
			subscriptionUpdate.mock.calls[0]
		);
	});

	it("grants nothing for an order that is not paid", async () => {
		for (const event of [
			{ ...paidOrder, type: "order.created" },
			{ ...paidOrder, data: { ...paidOrder.data, status: "pending" } },
			{ ...paidOrder, data: { ...paidOrder.data, status: "refunded" } },
			{ ...paidOrder, data: { ...paidOrder.data, status: undefined } },
		]) {
			await payments.applyVerifiedPolarEvent(event);
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("grants nothing for a paid order of another product or without a buyer", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, product: { id: "pro-yearly-product" } },
		});
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, product: { id: "product-of-another-site" } },
		});
		await payments.applyVerifiedPolarEvent({
			...paidOrder,
			data: { ...paidOrder.data, customer: {} },
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("is not replaced or canceled by events of an older subscription", async () => {
		storedSubscription = lifetime;

		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "old-pro-subscription",
				status: "active",
				current_period_end: "2026-12-01T00:00:00.000Z",
				customer: { external_id: "user-5" },
				product: { id: "pro-monthly-product" },
			},
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-5" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("still cancels an ordinary subscription", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "subscription-9",
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "subscription-9", customer: { external_id: "user-6" } },
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-6", polarId: "subscription-9" },
			{ status: "canceled" }
		);
	});
});

describe("what a buyer already holds", () => {
	const future = new Date("2099-01-01T00:00:00.000Z");
	const packOrder = (id: string) => ({
		type: "order.paid",
		timestamp: "2026-09-25T00:00:00.000Z",
		data: {
			id,
			status: "paid",
			customer: { external_id: "user-7" },
			metadata: { type: "project-pack", userId: "user-7" },
			paid_at: "2026-09-25T00:00:00.000Z",
			product: { id: "project-pack-product" },
		},
	});

	it("keeps a subscriber on their plan at renewal when the product id is no longer configured", async () => {
		for (const tier of ["pro", "studio", "team"]) {
			subscriptionUpdate.mockClear();
			storedSubscription = {
				tier,
				status: "active",
				polarId: "subscription-old-price",
				// The paid period has just ended; the renewal extends it.
				currentPeriodEnd: new Date(ORDINARY_DAY.getTime() - 60_000),
			};

			await payments.applyVerifiedPolarEvent({
				type: "subscription.updated",
				data: {
					id: "subscription-old-price",
					status: "active",
					current_period_end: "2027-01-27T00:00:00.000Z",
					customer: { external_id: "user-7" },
					product: { id: "product-that-was-replaced" },
				},
			});

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-7" },
				expect.objectContaining({
					tier,
					status: "active",
					polarId: "subscription-old-price",
					currentPeriodEnd: new Date("2027-01-27T00:00:00.000Z"),
				}),
				{ upsert: true }
			);
		}
	});

	it("never starts or raises a plan from a product that is not configured", async () => {
		for (const stored of [
			null,
			{ tier: "pro", status: "canceled", polarId: "another-subscription" },
			{ tier: "studio", status: "active", polarId: "another-subscription" },
			{ tier: "free", status: "active", polarId: "subscription-new" },
			{ tier: "enterprise", status: "active", polarId: "subscription-new" },
			{ tier: "pro", status: "active" },
		]) {
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent({
				type: "subscription.created",
				data: {
					id: "subscription-new",
					status: "active",
					customer: { external_id: "user-7" },
					product: { id: "product-of-another-site" },
				},
			});
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("keeps a Project Pack when an older subscription is canceled or ends", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "order-pack",
			currentPeriodEnd: future,
			expiresAt: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "old-pro-subscription",
				status: "canceled",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("keeps a running Studio subscription when another subscription of the user ends", async () => {
		storedSubscription = {
			tier: "studio",
			status: "active",
			polarId: "studio-subscription",
			currentPeriodEnd: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "other-subscription", customer: { external_id: "user-7" } },
		});
		await payments.applyVerifiedPolarEvent({
			type: "subscription.updated",
			data: {
				id: "other-subscription",
				status: "past_due",
				customer: { external_id: "user-7" },
				product: { id: "pro-yearly-product" },
			},
		});

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("still cancels the Studio subscription the row came from", async () => {
		storedSubscription = {
			tier: "studio",
			status: "active",
			polarId: "studio-subscription",
			currentPeriodEnd: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.canceled",
			data: { id: "studio-subscription", customer: { external_id: "user-7" } },
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-7", polarId: "studio-subscription" },
			{ status: "canceled" }
		);
	});

	it("lets a new running subscription replace a Project Pack", async () => {
		storedSubscription = {
			tier: "pro",
			status: "active",
			polarId: "order-pack",
			currentPeriodEnd: future,
			expiresAt: future,
		};

		await payments.applyVerifiedPolarEvent({
			type: "subscription.created",
			data: {
				id: "new-pro-subscription",
				status: "active",
				current_period_end: "2027-01-27T00:00:00.000Z",
				customer: { external_id: "user-7" },
				product: { id: "pro-monthly-product" },
			},
		});

		expect(subscriptionUpdate).toHaveBeenCalledWith(
			{ userId: "user-7" },
			expect.objectContaining({
				tier: "pro",
				status: "active",
				polarId: "new-pro-subscription",
				expiresAt: null,
			}),
			{ upsert: true }
		);
	});

	it("does not let a pack order that is delivered again take away a later plan", async () => {
		for (const stored of [
			{ tier: "lifetime", status: "active", polarId: "order-lifetime" },
			{
				tier: "studio",
				status: "active",
				polarId: "studio-subscription",
				currentPeriodEnd: future,
			},
			{
				tier: "pro",
				status: "active",
				polarId: "a-newer-pack-order",
				currentPeriodEnd: future,
				expiresAt: future,
			},
		]) {
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent(packOrder("order-old-pack"));
		}

		expect(subscriptionUpdate).not.toHaveBeenCalled();
	});

	it("honours a paid pack for an account whose earlier plan has ended or was canceled", async () => {
		for (const stored of [
			{ tier: "pro", status: "canceled", polarId: "old-subscription" },
			{
				tier: "pro",
				status: "active",
				polarId: "old-subscription",
				currentPeriodEnd: new Date(ORDINARY_DAY.getTime() - 60_000),
			},
		]) {
			subscriptionUpdate.mockClear();
			storedSubscription = stored;
			await payments.applyVerifiedPolarEvent(packOrder("order-pack-2"));

			expect(subscriptionUpdate).toHaveBeenCalledWith(
				{ userId: "user-7", refundedOrderIds: { $ne: "order-pack-2" } },
				expect.objectContaining({
					tier: "pro",
					status: "active",
					polarId: "order-pack-2",
				}),
				{ upsert: true }
			);
		}
	});
});

describe("Black Friday and Cyber Monday checkout", () => {
	const blackFriday = new Date("2026-11-27T15:00:00.000Z");

	it("applies the deal to a lifetime checkout during the window", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate).toHaveBeenCalledWith({
			discountId: "discount-seasonal",
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("applies the deal to a monthly plan but not to the yearly plan", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "pro", "monthly");
		await payments.createCheckout("user-1", "pro", "yearly");

		expect(checkoutCreate).toHaveBeenNthCalledWith(1, {
			discountId: "discount-seasonal",
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["pro-monthly-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkoutCreate).toHaveBeenNthCalledWith(2, {
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["pro-yearly-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("applies the deal to the first month of a sponsorship", async () => {
		setSystemTime(blackFriday);

		await payments.createSponsorshipCheckout(
			"starter",
			"onboard-1",
			"http://localhost:3001/sponsorships/onboard"
		);

		expect(checkoutCreate).toHaveBeenCalledWith({
			discountId: "discount-seasonal",
			metadata: {
				type: "sponsorship",
				slot: "starter",
				onboardToken: "onboard-1",
			},
			products: ["sponsor-starter-product"],
			successUrl: "http://localhost:3001/sponsorships/onboard",
		});
	});

	it("charges list price outside the window without asking Polar", async () => {
		await payments.createCheckout("user-1", "lifetime");

		expect(discountList).not.toHaveBeenCalled();
		expect(checkoutCreate).toHaveBeenCalledWith({
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("still sells at list price when Polar refuses the discount", async () => {
		setSystemTime(blackFriday);
		checkoutCreate.mockImplementationOnce(() => {
			throw new Error("Discount is not redeemable");
		});

		const checkout = await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate).toHaveBeenCalledTimes(2);
		expect(checkoutCreate).toHaveBeenLastCalledWith({
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkout.url).toBe("https://checkout.example.test/project-pack");
	});

	it("never changes the Polar discount from a checkout that matches it", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "lifetime");

		expect(discountCreate).not.toHaveBeenCalled();
		expect(discountUpdate).not.toHaveBeenCalled();
	});
});
