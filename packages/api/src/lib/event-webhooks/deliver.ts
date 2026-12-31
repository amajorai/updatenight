import type { WebhookPost } from "@updatenight/scraper/webhook-post";
import type { EventWebhookDeliveryStatus } from "@updatenight/types/event-webhooks";
import { openWebhookSecret, webhookHeaders } from "./signing.ts";

/**
 * Sends the waiting deliveries. A delivery is claimed before it is sent, so
 * two servers do not send the same try, and a server that stops halfway
 * leaves it for a later run. Any 2xx answer counts as delivered; everything
 * else, a redirect included, is tried again later.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** The wait after each failed try: six tries over about a day. */
export const RETRY_WAITS_MS: readonly number[] = [
	MINUTE_MS,
	10 * MINUTE_MS,
	HOUR_MS,
	5 * HOUR_MS,
	18 * HOUR_MS,
];
export const MAX_ATTEMPTS = RETRY_WAITS_MS.length + 1;
/** Events in a row that used up every try before a webhook is turned off. */
export const MAX_FAILURES_IN_A_ROW = 5;
/** Longer than one try can take, so a running one is not claimed again. */
export const DELIVERY_LEASE_MS = 2 * MINUTE_MS;
/** One run stops here, so new items are looked for again. */
export const DELIVER_RUN_MS = 5 * MINUTE_MS;
const WORKERS = 8;

export interface ClaimedDelivery {
	/** This try included. */
	attempts: number;
	body: string;
	event: string;
	id: string;
	subscriptionId: string;
}

export interface WebhookTarget {
	active: boolean;
	/** Sealed, as it is stored. */
	secret: string;
	url: string;
}

export interface DeliveryResult {
	nextTryAt: Date | null;
	responseCode: number | null;
	status: EventWebhookDeliveryStatus;
}

export interface DeliverStore {
	/** Counts one delivery that is given up; answers whether it turned off. */
	addFailure: (subscriptionId: string, limit: number) => Promise<boolean>;
	/** Takes the delivery that is due longest, or null. */
	claimDelivery: (input: {
		leaseUntil: Date;
		now: Date;
		/** Webhooks to leave alone. */
		skip: string[];
	}) => Promise<ClaimedDelivery | null>;
	clearFailures: (subscriptionId: string) => Promise<void>;
	saveResult: (deliveryId: string, result: DeliveryResult) => Promise<void>;
	webhook: (subscriptionId: string) => Promise<WebhookTarget | null>;
}

/** One POST; answers with the HTTP status and throws when nothing answered. */
export type PostWebhook = (post: WebhookPost) => Promise<number>;

export interface DeliverDeps {
	now: () => Date;
	post: PostWebhook;
	secretKey: string;
	/** Whether the server stops: nothing new is taken then. */
	stopping?: () => boolean;
	store: DeliverStore;
}

export interface DeliverStats {
	delivered: number;
	failed: number;
	turnedOff: number;
}

/** Signs and sends one delivery; null when there was no answer at all. */
export async function sendDelivery(
	delivery: Pick<ClaimedDelivery, "body" | "event" | "id">,
	target: Pick<WebhookTarget, "secret" | "url">,
	deps: Pick<DeliverDeps, "now" | "post" | "secretKey">
): Promise<number | null> {
	try {
		return await deps.post({
			body: delivery.body,
			headers: webhookHeaders({
				body: delivery.body,
				deliveryId: delivery.id,
				event: delivery.event,
				now: deps.now(),
				secret: openWebhookSecret(target.secret, deps.secretKey),
			}),
			url: target.url,
		});
	} catch {
		return null;
	}
}

export function isDelivered(responseCode: number | null): boolean {
	return responseCode !== null && responseCode >= 200 && responseCode < 300;
}

/** What to store after a try that ended with this answer. */
export function resultOf(
	responseCode: number | null,
	attempts: number,
	now: Date
): DeliveryResult {
	if (isDelivered(responseCode)) {
		return { nextTryAt: null, responseCode, status: "delivered" };
	}
	const wait = RETRY_WAITS_MS[attempts - 1];
	return wait === undefined
		? { nextTryAt: null, responseCode, status: "failed" }
		: {
				nextTryAt: new Date(now.getTime() + wait),
				responseCode,
				status: "pending",
			};
}

async function deliverOne(
	delivery: ClaimedDelivery,
	deps: DeliverDeps,
	stats: DeliverStats
): Promise<boolean> {
	const { store } = deps;
	const target = await store.webhook(delivery.subscriptionId);
	if (!target?.active) {
		await store.saveResult(delivery.id, {
			nextTryAt: null,
			responseCode: null,
			status: "failed",
		});
		return false;
	}
	const responseCode = await sendDelivery(delivery, target, deps);
	const result = resultOf(responseCode, delivery.attempts, deps.now());
	await store.saveResult(delivery.id, result);
	if (result.status === "delivered") {
		stats.delivered += 1;
		await store.clearFailures(delivery.subscriptionId);
		return true;
	}
	if (result.status === "failed") {
		stats.failed += 1;
		if (
			await store.addFailure(delivery.subscriptionId, MAX_FAILURES_IN_A_ROW)
		) {
			stats.turnedOff += 1;
		}
	}
	return false;
}

/** Sends what is due, one at a time per webhook and a few webhooks at once. */
export async function deliverWaiting(deps: DeliverDeps): Promise<DeliverStats> {
	const stats: DeliverStats = { delivered: 0, failed: 0, turnedOff: 0 };
	const stopAt = deps.now().getTime() + DELIVER_RUN_MS;
	const busy = new Set<string>();
	// A webhook that did not answer well is left alone until the next run, so
	// one dead address does not hold up the others.
	const failing = new Set<string>();
	const worker = async () => {
		for (;;) {
			const now = deps.now();
			if (now.getTime() >= stopAt || deps.stopping?.()) {
				return;
			}
			const delivery = await deps.store.claimDelivery({
				leaseUntil: new Date(now.getTime() + DELIVERY_LEASE_MS),
				now,
				skip: [...busy, ...failing],
			});
			if (!delivery) {
				return;
			}
			const { subscriptionId } = delivery;
			busy.add(subscriptionId);
			try {
				if (!(await deliverOne(delivery, deps, stats))) {
					failing.add(subscriptionId);
				}
			} finally {
				busy.delete(subscriptionId);
			}
		}
	};
	const results = await Promise.allSettled(
		Array.from({ length: WORKERS }, worker)
	);
	const broken = results.find((result) => result.status === "rejected");
	if (broken) {
		throw broken.reason;
	}
	return stats;
}
