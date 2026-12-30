import { env } from "@updatenight/env/server";
import {
	CheckoutNotConfiguredError,
	FastTrackRefusedError,
} from "./checkout-errors.ts";
import { getClient, setting } from "./polar-client.ts";
import {
	getExternalUserId,
	isPaidOrder,
	type WebhookData,
} from "./polar-events.ts";

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** True when the fast-track product is configured, so the fee can be sold. */
export function fastTrackConfigured(): boolean {
	return (
		setting("POLAR_PRODUCT_FAST_TRACK") !== null &&
		Boolean(env.POLAR_ACCESS_TOKEN?.trim())
	);
}

/**
 * Starts the checkout of the fast-track review fee for one tool request.
 * Only the user who submitted that request can start it, and only while the
 * request is still waiting and not fast-tracked yet. A request of somebody
 * else is answered exactly like one that does not exist. The seasonal deals
 * never apply to this fee and no discount code is accepted.
 */
export async function createFastTrackCheckout(
	userId: string,
	toolRequestId: string
): Promise<{ url: string }> {
	const productId = setting("POLAR_PRODUCT_FAST_TRACK");
	if (!productId) {
		throw new CheckoutNotConfiguredError(
			"Fast-track review is not configured."
		);
	}
	const polar = getClient();
	if (!(userId && OBJECT_ID.test(toolRequestId))) {
		throw new FastTrackRefusedError("not_found");
	}
	const { ToolRequest } = await import("@updatenight/db");
	const request = await ToolRequest.findById(toolRequestId).lean<{
		priority?: boolean;
		status?: string;
		userId?: string;
	} | null>();
	if (!request?.userId || String(request.userId) !== userId) {
		throw new FastTrackRefusedError("not_found");
	}
	if (request.priority === true) {
		throw new FastTrackRefusedError("already_fast_tracked");
	}
	if (request.status !== "pending") {
		throw new FastTrackRefusedError("already_reviewed");
	}

	const checkout = await polar.checkouts.create({
		products: [productId],
		successUrl: env.POLAR_SUCCESS_URL,
		externalCustomerId: userId,
		allowDiscountCodes: false,
		metadata: { type: "fast-track", toolRequestId, userId },
	});
	return { url: checkout.url };
}

export function isFastTrackOrder(data: WebhookData): boolean {
	return data.metadata?.type === "fast-track";
}

// Marks a tool request as fast-tracked after its fee is paid. Everything must
// hold: the order says it is paid, it is an order of exactly the configured
// fast-track product, and it names a request of the buyer. The write changes
// a request once; the same event delivered again changes nothing.
export async function handleFastTrackPaid(
	data: WebhookData,
	timestamp: string | undefined
): Promise<void> {
	const fastTrackProduct = setting("POLAR_PRODUCT_FAST_TRACK");
	const productId = data.product?.id ?? data.product_id;
	const toolRequestId = data.metadata?.toolRequestId;
	const userId = getExternalUserId(data);
	if (
		!(
			isPaidOrder(data) &&
			fastTrackProduct &&
			productId === fastTrackProduct &&
			userId &&
			data.id &&
			typeof toolRequestId === "string" &&
			OBJECT_ID.test(toolRequestId)
		)
	) {
		return;
	}
	const paidTime = Date.parse(data.paid_at ?? timestamp ?? "");
	const { ToolRequest } = await import("@updatenight/db");
	await ToolRequest.updateOne(
		{ _id: toolRequestId, userId, priority: { $ne: true } },
		{
			$set: {
				priority: true,
				priorityPaidAt: new Date(
					Number.isFinite(paidTime) ? paidTime : Date.now()
				),
				priorityOrderId: data.id,
			},
		}
	);
}
