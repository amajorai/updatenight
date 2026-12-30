/**
 * What a Polar event carries, and how the handlers read it.
 */

export interface WebhookData {
	created_at?: string;
	current_period_end?: string;
	customer?: { email?: string; external_id?: string };
	customer_external_id?: string;
	/** The Polar customer an order or subscription hangs on. */
	customer_id?: string;
	id?: string;
	metadata?: {
		type?: string;
		slot?: string;
		onboardToken?: string;
		toolRequestId?: string;
		userId?: string;
	};
	paid_at?: string;
	product?: {
		id?: string;
		metadata?: {
			tier?: string;
			type?: string;
			slot?: string;
			onboardToken?: string;
		};
	};
	product_id?: string;
	status?: string;
	/** What the buyer paid for an order, in the smallest currency unit. */
	total_amount?: number;
}

export interface VerifiedPolarEvent {
	data: WebhookData;
	timestamp?: string;
	type: string;
}

export function metadataText(value: unknown): string | undefined {
	return typeof value === "string" && value ? value : undefined;
}

// The account an event is about. The customer's external id names it first.
// The checkout metadata names the account that paid; this server writes it
// from the session, never from a request. It serves when the order hangs on a
// customer without an external id. When both name an account and differ, the
// external id wins: metadata never moves a plan away from a linked customer.
export function getExternalUserId(data: WebhookData): string | undefined {
	const externalId =
		metadataText(data.customer?.external_id) ??
		metadataText(data.customer_external_id);
	const paidBy = metadataText(data.metadata?.userId);
	if (externalId && paidBy && externalId !== paidBy) {
		console.warn(
			`[payments] Polar object ${data.id ?? "(no id)"} names one account in the customer's external id and another in the checkout metadata. The external id is used.`
		);
	}
	return externalId ?? paidBy;
}

// The order itself must say it is paid, whatever the event is called. A
// pending, refunded or partially refunded order gives nothing.
export function isPaidOrder(data: WebhookData): boolean {
	return data.status === "paid";
}
