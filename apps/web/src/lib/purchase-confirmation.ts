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
