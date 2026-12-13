export type PurchaseConfirmation =
	| { status: "active"; tier: string }
	| { status: "pending" };

export function getPurchaseConfirmation(
	subscription: {
		status?: string;
		tier?: string;
	} | null
): PurchaseConfirmation {
	if (
		subscription?.status === "active" &&
		subscription.tier &&
		subscription.tier !== "free"
	) {
		return { status: "active", tier: subscription.tier };
	}
	return { status: "pending" };
}

/**
 * What /success shows. Only an active paid tier counts as a payment. A
 * checkout_id in the URL (Polar adds it on return) only means the buyer may
 * have just paid and the webhook is not in yet; it proves nothing, so it only
 * picks "confirming" over "no-purchase".
 */
export type SuccessPageState =
	| { kind: "active"; tier: string }
	| { kind: "confirming"; refreshHref: string }
	| { kind: "no-purchase" };

function firstParam(value: string | string[] | undefined): string {
	const raw = Array.isArray(value) ? value[0] : value;
	return typeof raw === "string" ? raw.trim() : "";
}

export function getSuccessPageState(
	confirmation: PurchaseConfirmation,
	checkoutIdParam: string | string[] | undefined
): SuccessPageState {
	if (confirmation.status === "active") {
		return { kind: "active", tier: confirmation.tier };
	}
	const checkoutId = firstParam(checkoutIdParam);
	if (checkoutId) {
		return {
			kind: "confirming",
			refreshHref: `/success?checkout_id=${encodeURIComponent(checkoutId)}`,
		};
	}
	return { kind: "no-purchase" };
}
