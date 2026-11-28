import type { PricingTier } from "@updatenight/types";
import { EntryBadge } from "./entry-badge";

interface PricingBadgeProps {
	className?: string;
	pricing: PricingTier;
}

export function PricingBadge({ pricing, className }: PricingBadgeProps) {
	return (
		<EntryBadge className={className} pricing={pricing} variant="pricing" />
	);
}
