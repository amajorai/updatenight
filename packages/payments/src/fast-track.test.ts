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

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_FAST_TRACK",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PROJECT_PACK",
	"POLAR_SUCCESS_URL",
	"POLAR_WEBHOOK_SECRET",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

const secret = "polar-raw-secret";
const REQUEST_ID = "64b7f0c2a1d3e4f5a6b7c8d9";
const OTHER_REQUEST_ID = "64b7f0c2a1d3e4f5a6b7c8da";
// Black Friday 2026: the seasonal deal runs, and the fee still gets none.
const date = "2026-11-27T10:00:00.000Z";

process.env.SKIP_ENV_VALIDATION = "1";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";

const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/fast-track",
}));
const discountList = mock(async () => ({ result: { items: [] } }));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: discountList };
}

let storedRequest: Record<string, unknown> | null = null;
const findRequest = mock((_id: string) => ({
	lean: async () => storedRequest,
}));
const requestWrites: unknown[][] = [];
const updateRequest = mock((...args: unknown[]) => {
	requestWrites.push(args);
	return Promise.resolve({ modifiedCount: 1 });
});
const subscriptionWrites: unknown[][] = [];

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Subscription: {
		findOne: () => ({ lean: () => Promise.resolve(null) }),
		findOneAndUpdate: (...args: unknown[]) => {
			subscriptionWrites.push(args);
			return Promise.resolve(null);
		},
	},
	ToolRequest: { findById: findRequest, updateOne: updateRequest },
	client: { db: () => ({ collection: () => ({ findOne: async () => null }) }) },
}));

const payments = await import("./index.ts");

beforeEach(() => {
	// A fixed clock: the signed requests below carry this time.
	setSystemTime(new Date(date));
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	process.env.POLAR_WEBHOOK_SECRET = secret;
	storedRequest = { userId: "owner", status: "pending", priority: false };
	checkoutCreate.mockClear();
	discountList.mockClear();
	findRequest.mockClear();
	updateRequest.mockClear();
	requestWrites.length = 0;
	subscriptionWrites.length = 0;
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
});

describe("fast-track checkout", () => {
	it("starts a checkout of the fast-track product for the owner of the request", async () => {
		const checkout = await payments.createFastTrackCheckout(
			"owner",
			REQUEST_ID
		);

		expect(checkout).toEqual({
			url: "https://checkout.example.test/fast-track",
		});
		expect(findRequest).toHaveBeenCalledWith(REQUEST_ID);
		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate).toHaveBeenCalledWith({
			products: ["fast-track-product"],
			successUrl: "http://localhost:3001/success",
			externalCustomerId: "owner",
			allowDiscountCodes: false,
			metadata: {
				type: "fast-track",
				toolRequestId: REQUEST_ID,
				userId: "owner",
			},
		});
	});

	it("never gets a seasonal discount", async () => {
		await payments.createFastTrackCheckout("owner", REQUEST_ID);

		expect(discountList).not.toHaveBeenCalled();
		expect(checkoutCreate.mock.calls[0]?.[0]).not.toHaveProperty("discountId");
	});

	it("refuses a request of another user exactly like one that does not exist", async () => {
		const refusals: unknown[] = [];
		for (const stored of [
			null,
			{ userId: "someone-else", status: "pending" },
			{ status: "pending" },
			{ userId: "", status: "pending" },
		]) {
			storedRequest = stored;
			const error = await payments
				.createFastTrackCheckout("owner", REQUEST_ID)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(payments.FastTrackRefusedError);
			refusals.push({
				reason: (error as { reason?: string }).reason,
				message: (error as Error).message,
			});
		}

		expect(new Set(refusals.map((refusal) => JSON.stringify(refusal)))).toEqual(
			new Set([
				JSON.stringify({
					reason: "not_found",
					message: "Fast-track review cannot be bought for this request.",
				}),
			])
		);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("refuses an id that is not a request id without asking the database", async () => {
		for (const id of ["", "abc", "../admin", `${REQUEST_ID}0`, "{$ne:null}"]) {
			await expect(
				payments.createFastTrackCheckout("owner", id)
			).rejects.toMatchObject({ reason: "not_found" });
		}
		await expect(
			payments.createFastTrackCheckout("", REQUEST_ID)
		).rejects.toMatchObject({ reason: "not_found" });

		expect(findRequest).not.toHaveBeenCalled();
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("sells the fee once per request and only while the request waits", async () => {
		storedRequest = { userId: "owner", status: "pending", priority: true };
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toMatchObject({ reason: "already_fast_tracked" });

		storedRequest = { userId: "owner", status: "reviewed", priority: false };
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toMatchObject({ reason: "already_reviewed" });

		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("is not configured without the product id or the access token, and calls nothing", async () => {
		for (const blank of [undefined, "", "  "]) {
			if (blank === undefined) {
				delete process.env.POLAR_PRODUCT_FAST_TRACK;
			} else {
				process.env.POLAR_PRODUCT_FAST_TRACK = blank;
			}
			expect(payments.fastTrackConfigured()).toBe(false);
			await expect(
				payments.createFastTrackCheckout("owner", REQUEST_ID)
			).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		}
		process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
		delete process.env.POLAR_ACCESS_TOKEN;
		expect(payments.fastTrackConfigured()).toBe(false);
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);

		expect(findRequest).not.toHaveBeenCalled();
		expect(checkoutCreate).not.toHaveBeenCalled();
	});
});

const paidEvent = {
	type: "order.paid",
	timestamp: date,
	data: {
		id: "order-fast-track",
		status: "paid",
		customer: { external_id: "owner" },
		metadata: {
			type: "fast-track",
			toolRequestId: REQUEST_ID,
			userId: "owner",
		},
		product: { id: "fast-track-product" },
	},
};

describe("fast-track webhook", () => {
	it("marks the request of the buyer as priority after a paid order of the fast-track product", async () => {
		await payments.applyVerifiedPolarEvent(paidEvent);

		expect(requestWrites).toEqual([
			[
				{ _id: REQUEST_ID, userId: "owner", priority: { $ne: true } },
				{
					$set: {
						priority: true,
						priorityPaidAt: new Date(date),
						priorityOrderId: "order-fast-track",
					},
				},
			],
		]);
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("is the same conditional write when the event is delivered again", async () => {
		await payments.applyVerifiedPolarEvent(paidEvent);
		await payments.applyVerifiedPolarEvent(paidEvent);

		// The filter only matches a request that is not priority yet, so the
		// second delivery cannot move the paid date or change anything else.
		expect(requestWrites).toHaveLength(2);
		expect(requestWrites[1]).toEqual(requestWrites[0]);
		expect(requestWrites[0]?.[0]).toMatchObject({ priority: { $ne: true } });
	});

	it("does nothing for an order that is not paid", async () => {
		for (const event of [
			{ ...paidEvent, type: "order.created" },
			{ ...paidEvent, type: "order.updated" },
			{ ...paidEvent, type: "order.refunded" },
			{ ...paidEvent, type: "checkout.created" },
			{ ...paidEvent, data: { ...paidEvent.data, status: "pending" } },
			{ ...paidEvent, data: { ...paidEvent.data, status: "refunded" } },
			{ ...paidEvent, data: { ...paidEvent.data, status: undefined } },
		]) {
			await payments.applyVerifiedPolarEvent(event);
		}

		expect(updateRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("does nothing for an order of any other product, whatever its metadata says", async () => {
		for (const product of [
			undefined,
			{},
			{ id: "some-cheaper-product" },
			{ id: "pro-yearly-product" },
			{ id: "lifetime-product" },
			{ id: "project-pack-product" },
		]) {
			await payments.applyVerifiedPolarEvent({
				...paidEvent,
				data: { ...paidEvent.data, product },
			});
		}

		expect(updateRequest).not.toHaveBeenCalled();
		// An order marked as a fast-track fee never becomes a plan either.
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("does nothing while the fast-track product is not configured", async () => {
		delete process.env.POLAR_PRODUCT_FAST_TRACK;
		await payments.applyVerifiedPolarEvent(paidEvent);
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: { ...paidEvent.data, product: { id: "" } },
		});

		expect(updateRequest).not.toHaveBeenCalled();
	});

	it("does nothing without a buyer or without a usable request id", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: {
				...paidEvent.data,
				customer: {},
				metadata: { type: "fast-track", toolRequestId: REQUEST_ID },
			},
		});
		for (const toolRequestId of [undefined, "", "abc", { $ne: null }, 42]) {
			await payments.applyVerifiedPolarEvent({
				...paidEvent,
				data: {
					...paidEvent.data,
					metadata: { type: "fast-track", toolRequestId } as never,
				},
			});
		}

		expect(updateRequest).not.toHaveBeenCalled();
	});

	it("only ever matches a request of the buyer", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: {
				...paidEvent.data,
				customer: { external_id: "buyer" },
				metadata: {
					type: "fast-track",
					toolRequestId: OTHER_REQUEST_ID,
					userId: "owner",
				},
			},
		});

		// The buyer is the signed-in customer of the order, not the metadata.
		expect(requestWrites[0]?.[0]).toEqual({
			_id: OTHER_REQUEST_ID,
			userId: "buyer",
			priority: { $ne: true },
		});
	});
});

// A full order as Polar sends it, so the path through the signature check
// and the provider's own parser is covered as well.
const customer = {
	id: "customer",
	created_at: date,
	modified_at: null,
	metadata: {},
	external_id: "owner",
	email: "owner@example.com",
	email_verified: true,
	name: null,
	billing_address: null,
	tax_id: null,
	organization_id: "org",
	deleted_at: null,
	avatar_url: "https://example.com/avatar",
};
function order(overrides: Record<string, unknown> = {}) {
	return {
		id: "order-fast-track",
		created_at: date,
		modified_at: null,
		status: "paid",
		paid: true,
		subtotal_amount: 1900,
		discount_amount: 0,
		net_amount: 1900,
		tax_amount: 0,
		total_amount: 1900,
		applied_balance_amount: 0,
		due_amount: 0,
		refunded_amount: 0,
		refunded_tax_amount: 0,
		currency: "usd",
		billing_reason: "purchase",
		billing_name: null,
		billing_address: null,
		invoice_number: "UN-0001",
		is_invoice_generated: false,
		customer_id: "customer",
		product_id: "fast-track-product",
		discount_id: null,
		subscription_id: null,
		checkout_id: null,
		metadata: {
			type: "fast-track",
			toolRequestId: REQUEST_ID,
			userId: "owner",
		},
		platform_fee_amount: 0,
		platform_fee_currency: null,
		customer,
		user_id: "polar-user",
		product: {
			metadata: {},
			id: "fast-track-product",
			created_at: date,
			modified_at: null,
			trial_interval: null,
			trial_interval_count: null,
			name: "Fast-track review",
			description: null,
			recurring_interval: null,
			recurring_interval_count: null,
			is_recurring: false,
			is_archived: false,
			organization_id: "org",
		},
		discount: null,
		subscription: null,
		items: [],
		description: "Fast-track review",
		...overrides,
	};
}

async function signedRequest(
	payload: unknown,
	options: { signWith?: string; tamper?: boolean; unsigned?: boolean } = {}
) {
	const body = JSON.stringify(payload);
	const timestamp = String(Math.floor(Date.now() / 1000));
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (!options.unsigned) {
		const key = await crypto.subtle.importKey(
			"raw",
			new TextEncoder().encode(options.signWith ?? secret),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["sign"]
		);
		const signature = Buffer.from(
			await crypto.subtle.sign(
				"HMAC",
				key,
				new TextEncoder().encode(`delivery.${timestamp}.${body}`)
			)
		).toString("base64");
		Object.assign(headers, {
			"webhook-id": "delivery",
			"webhook-timestamp": timestamp,
			"webhook-signature": `v1,${signature}`,
		});
	}
	return new Request("https://api.test/api/billing/webhook", {
		method: "POST",
		headers,
		body: options.tamper ? body.replace(REQUEST_ID, OTHER_REQUEST_ID) : body,
	});
}

describe("fast-track webhook through the signature check", () => {
	const event = { type: "order.paid", timestamp: date, data: order() };

	it("does nothing for a forged, unsigned or altered event", async () => {
		await expect(
			payments.handleWebhook(await signedRequest(event, { unsigned: true }))
		).rejects.toThrow();
		await expect(
			payments.handleWebhook(
				await signedRequest(event, { signWith: "another-secret" })
			)
		).rejects.toThrow();
		await expect(
			payments.handleWebhook(await signedRequest(event, { tamper: true }))
		).rejects.toThrow();
		delete process.env.POLAR_WEBHOOK_SECRET;
		await expect(
			payments.handleWebhook(await signedRequest(event))
		).rejects.toThrow();

		expect(updateRequest).not.toHaveBeenCalled();
		expect(findRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("marks the request for a signed paid order as Polar sends it", async () => {
		await payments.handleWebhook(await signedRequest(event));

		expect(requestWrites).toEqual([
			[
				{ _id: REQUEST_ID, userId: "owner", priority: { $ne: true } },
				{
					$set: {
						priority: true,
						priorityPaidAt: new Date(date),
						priorityOrderId: "order-fast-track",
					},
				},
			],
		]);
	});

	it("does nothing for a signed order that is not paid or is for another product", async () => {
		await payments.handleWebhook(
			await signedRequest({
				type: "order.created",
				timestamp: date,
				data: order({ status: "pending", paid: false }),
			})
		);
		await payments.handleWebhook(
			await signedRequest({
				type: "order.paid",
				timestamp: date,
				data: order({
					product_id: "some-cheaper-product",
					product: { ...order().product, id: "some-cheaper-product" },
				}),
			})
		);

		expect(updateRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("grants Lifetime for a signed paid order of the lifetime product as Polar sends it", async () => {
		await payments.handleWebhook(
			await signedRequest({
				type: "order.paid",
				timestamp: date,
				data: order({
					id: "order-lifetime",
					metadata: {},
					product_id: "lifetime-product",
					product: { ...order().product, id: "lifetime-product" },
				}),
			})
		);

		expect(subscriptionWrites).toEqual([
			[
				{ userId: "owner", refundedOrderIds: { $ne: "order-lifetime" } },
				{
					userId: "owner",
					tier: "lifetime",
					status: "active",
					polarId: "order-lifetime",
					currentPeriodEnd: null,
					expiresAt: null,
				},
				{ upsert: true },
			],
		]);
		expect(updateRequest).not.toHaveBeenCalled();
	});
});
