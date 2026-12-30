/**
 * The subscriptions a Lifetime plan takes the place of. Polar bills a
 * subscription until somebody ends it, so a member who buys Lifetime would
 * keep paying for Pro next to it.
 */
import type { Polar } from "@polar-sh/sdk";
import { getClient, setting } from "./polar-client.ts";
import { paidTierOfProduct } from "./polar-products.ts";

const PAGE_SIZE = 100;

// The states in which Polar still asks for money.
const BILLED_STATES = new Set(["active", "past_due", "trialing"]);

interface Buyer {
	/** The Polar customer the order hangs on. */
	customerId?: string;
	userId: string;
}

/** The part of a Polar subscription that is read here. */
interface PolarSubscription {
	cancelAtPeriodEnd: boolean;
	id: string;
	metadata: Record<string, unknown>;
	product: { id: string; metadata: Record<string, unknown> };
	status: string;
}

function isBilledPlan(subscription: PolarSubscription): boolean {
	const { id, metadata } = subscription.product;
	const tier = typeof metadata.tier === "string" ? metadata.tier : undefined;
	return (
		BILLED_STATES.has(subscription.status) &&
		!subscription.cancelAtPeriodEnd &&
		// Only a plan of this site: a sponsor's subscription is left alone.
		paidTierOfProduct({ product: { id, metadata: { tier } } }) !== null
	);
}

async function billedPlansOf(buyer: Buyer): Promise<Set<string>> {
	const polar = getClient();
	const found = new Set<string>();
	const linked = await polar.subscriptions.list({
		externalCustomerId: buyer.userId,
		limit: PAGE_SIZE,
	});
	for await (const page of linked) {
		for (const subscription of page.result.items) {
			if (isBilledPlan(subscription)) {
				found.add(subscription.id);
			}
		}
	}
	if (!buyer.customerId) {
		return found;
	}
	// A customer without an external id is not in that list. The checkout
	// metadata says which account such a subscription belongs to.
	const sameCustomer = await polar.subscriptions.list({
		customerId: buyer.customerId,
		limit: PAGE_SIZE,
	});
	for await (const page of sameCustomer) {
		for (const subscription of page.result.items) {
			if (
				isBilledPlan(subscription) &&
				subscription.metadata.userId === buyer.userId
			) {
				found.add(subscription.id);
			}
		}
	}
	return found;
}

async function endWithPaidPeriod(polar: Polar, id: string): Promise<void> {
	try {
		await polar.subscriptions.update({
			id,
			subscriptionUpdate: { cancelAtPeriodEnd: true },
		});
	} catch (error) {
		// It ended since the list was read, so nothing is billed any more. Polar
		// answers that with the same status as a refused key.
		if (
			!(error instanceof Error && error.name === "AlreadyCanceledSubscription")
		) {
			throw error;
		}
	}
}

/** True when asking again cannot help: Polar refuses this key. */
function isRefused(error: unknown): boolean {
	const status = (error as { statusCode?: unknown } | null)?.statusCode;
	return status === 401 || status === 403;
}

/**
 * Stops the renewal of every plan subscription of a Lifetime buyer. Each one
 * runs until the end of the month or year that is paid, and is not billed
 * again. Safe to repeat: one that already ends is skipped. When Polar cannot
 * be reached the error goes up, so the payment event is sent again.
 */
export async function endReplacedSubscriptions(buyer: Buyer): Promise<void> {
	if (!setting("POLAR_ACCESS_TOKEN")) {
		return;
	}
	try {
		const polar = getClient();
		for (const id of await billedPlansOf(buyer)) {
			await endWithPaidPeriod(polar, id);
		}
	} catch (error) {
		if (!isRefused(error)) {
			throw error;
		}
		// Sending the event again would fail the same way each time.
		console.error(
			"[payments] A Lifetime buyer's earlier subscription may still be billed: Polar refused the request. End it by hand in Polar."
		);
	}
}
