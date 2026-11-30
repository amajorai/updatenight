import type { DealCurrency, DealTier } from "./types";

// Prices from deals-plan.md (not yet confirmed by the owner). Software pays
// in USD, Singapore shops in SGD. Plain module, so server components can
// read the prices too.
export const DEAL_PRICES: Record<DealTier, Record<DealCurrency, number>> = {
	free: { SGD: 0, USD: 0 },
	featured: { SGD: 39, USD: 29 },
	hero: { SGD: 249, USD: 199 },
	pass: { SGD: 129, USD: 99 },
};

export function formatPrice(tier: DealTier, currency: DealCurrency): string {
	const amount = DEAL_PRICES[tier][currency];
	if (amount === 0) {
		return "Free";
	}
	return `${currency === "SGD" ? "S$" : "$"}${amount}`;
}
