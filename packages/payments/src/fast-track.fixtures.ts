import { mock, setSystemTime } from "bun:test";

// Shared stand-ins of fast-track.test.ts and fast-track-signature.test.ts:
// the settings, Polar, the stored tool request and the signed order. A test
// file registers resetFastTrack and restoreFastTrack as its hooks.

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
export const REQUEST_ID = "64b7f0c2a1d3e4f5a6b7c8d9";
export const OTHER_REQUEST_ID = "64b7f0c2a1d3e4f5a6b7c8da";
// Black Friday 2026: the seasonal deal runs, and the fee still gets none.
export const date = "2026-11-27T10:00:00.000Z";

process.env.SKIP_ENV_VALIDATION = "1";
process.env.POLAR_SUCCESS_URL = "http://localhost:3001/success";

export const checkoutCreate = mock(async (_input: Record<string, unknown>) => ({
	url: "https://checkout.example.test/fast-track",
}));
export const discountList = mock(async () => ({ result: { items: [] } }));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: discountList };
	subscriptions = { list: async () => [{ result: { items: [] } }] };
}

export const waitingRequest: Record<string, unknown> = {
	userId: "owner",
	status: "pending",
	priority: false,
};
// The stored request the checkout is for. A test file that stores another one
// says here how to read it.
let storedRequest: () => Record<string, unknown> | null = () => waitingRequest;
export function readStoredRequest(read: typeof storedRequest) {
	storedRequest = read;
}
export const findRequest = mock((_id: string) => ({
	lean: async () => storedRequest(),
}));
export const requestWrites: unknown[][] = [];
export const updateRequest = mock((...args: unknown[]) => {
	requestWrites.push(args);
	return Promise.resolve({ modifiedCount: 1 });
});
export const subscriptionWrites: unknown[][] = [];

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

export const payments = await import("./index.ts");

export function resetFastTrack() {
	// A fixed clock: the signed requests below carry this time.
	setSystemTime(new Date(date));
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_PROJECT_PACK = "project-pack-product";
	process.env.POLAR_WEBHOOK_SECRET = secret;
	checkoutCreate.mockClear();
	discountList.mockClear();
	findRequest.mockClear();
	updateRequest.mockClear();
	requestWrites.length = 0;
	subscriptionWrites.length = 0;
}

export function restoreFastTrack() {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
}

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
export function order(overrides: Record<string, unknown> = {}) {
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

export async function signedRequest(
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
