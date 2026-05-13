import { cn } from "../lib/utils";

type PricingTier = "free" | "freemium" | "paid" | "open-source" | "unknown";

const labels: Record<PricingTier, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
	unknown: "Pricing unclear",
};

const styles: Record<PricingTier, string> = {
	free: "bg-emerald-500/15 text-emerald-400",
	freemium: "bg-blue-500/15 text-blue-400",
	paid: "bg-foreground/10 text-foreground/60",
	"open-source": "bg-[#F5C518]/15 text-[#F5C518]",
	unknown: "bg-foreground/5 text-foreground/40",
};

interface PricingBadgeProps {
	className?: string;
	pricing: PricingTier;
}

export function PricingBadge({ pricing, className }: PricingBadgeProps) {
	return (
		<span
			className={cn(
				"inline-flex items-center rounded px-2 py-0.5 font-medium text-xs",
				styles[pricing],
				className
			)}
		>
			{labels[pricing]}
		</span>
	);
}
