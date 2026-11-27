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
import { createHmac } from "node:crypto";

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
	polarSuccessUrl: process.env.POLAR_SUCCESS_URL,
	skipValidation: process.env.SKIP_ENV_VALIDATION,
};

process.env.BETTER_AUTH_SECRET ??=
	"payments-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27017/updatenight-payment-tests";
process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
process.env.POLAR_PRODUCT_SPONSOR_STARTER = "sponsor-starter-product";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";
process.env.SKIP_ENV_VALIDATION = "1";

const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/project-pack",
}));
const subscriptionUpdate = mock(
	async (_filter: unknown, _update: unknown, _options: unknown) => ({})
);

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

class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = {
		list: discountList,
		create: discountCreate,
		update: discountUpdate,
	};
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: { findOneAndUpdate: subscriptionUpdate },
}));

const payments = await import("./index.ts");
const { resetSeasonalDiscountCache } = await import("./seasonal-discounts.ts");

beforeEach(() => {
	checkoutCreate.mockClear();
	subscriptionUpdate.mockClear();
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
	restore("POLAR_SUCCESS_URL", originalEnv.polarSuccessUrl);
	restore("SKIP_ENV_VALIDATION", originalEnv.skipValidation);
});

describe("Project Pack payments", () => {
	it("creates a one-time checkout tied to the signed-in account", async () => {
		const checkout = await payments.createProjectPackCheckout("user-1");

		expect(checkoutCreate).toHaveBeenCalledWith({
			externalCustomerId: "user-1",
			metadata: { type: "project-pack", userId: "user-1" },
			products: ["project-pack-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkout.url).toBe("https://checkout.example.test/project-pack");
	});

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
			{ userId: "user-1" },
			entitlement,
			{ upsert: true }
		);
		expect(subscriptionUpdate).toHaveBeenNthCalledWith(
			2,
			{ userId: "user-1" },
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

describe("Black Friday and Cyber Monday checkout", () => {
	const blackFriday = new Date("2026-11-27T15:00:00.000Z");
	const ordinaryDay = new Date("2026-10-15T15:00:00.000Z");

	it("applies the deal to a lifetime checkout during the window", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate).toHaveBeenCalledWith({
			discountId: "discount-seasonal",
			externalCustomerId: "user-1",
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
			products: ["pro-monthly-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkoutCreate).toHaveBeenNthCalledWith(2, {
			externalCustomerId: "user-1",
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
		setSystemTime(ordinaryDay);

		await payments.createCheckout("user-1", "lifetime");

		expect(discountList).not.toHaveBeenCalled();
		expect(checkoutCreate).toHaveBeenCalledWith({
			externalCustomerId: "user-1",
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

describe("Polar webhook verification", () => {
	it("accepts Standard Webhooks headers signed with the configured secret", () => {
		const secret = "TestSecret";
		const body = JSON.stringify({ type: "unknown.event" });
		const webhookId = "message-1";
		const timestamp = Math.floor(Date.now() / 1000).toString();
		const signature = createHmac("sha256", secret)
			.update(`${webhookId}.${timestamp}.${body}`)
			.digest("base64");
		const headers = {
			"webhook-id": webhookId,
			"webhook-timestamp": timestamp,
			"webhook-signature": `v1,${signature}`,
		};

		expect(() => payments.validatePolarWebhook(body, headers, secret)).toThrow(
			"Failed to parse event"
		);
	});

	it("rejects an invalid Standard Webhooks signature", () => {
		const body = JSON.stringify({ type: "unknown.event" });
		const headers = {
			"webhook-id": "message-1",
			"webhook-timestamp": Math.floor(Date.now() / 1000).toString(),
			"webhook-signature": "v1,invalid",
		};

		expect(() =>
			payments.validatePolarWebhook(body, headers, "TestSecret")
		).toThrow("No matching signature found");
	});
});
