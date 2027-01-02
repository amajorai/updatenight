import type { CatalogEntryKind, PricingTier } from "@updatenight/types";
import { Megaphone, Star } from "lucide-react";
import { Badge, type BadgeProps } from "./badge";
import { TypeBadge } from "./type-badge";
import { VerifiedBadge } from "./verified-badge";

export const ENTRY_KIND_LABELS: Record<CatalogEntryKind, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
};

export const PRICING_LABELS: Record<PricingTier, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
	unknown: "Pricing unclear",
};

type EntryBadgeProps = Pick<BadgeProps, "className" | "size"> &
	(
		| { variant: "kind"; kind: CatalogEntryKind }
		| { variant: "pricing"; pricing: PricingTier }
		| { variant: "sponsored" | "featured" | "verified" }
	);

/** One badge for every entry fact shown on cards and detail pages. */
export function EntryBadge(props: EntryBadgeProps) {
	const { className, size } = props;
	switch (props.variant) {
		case "kind":
			return <TypeBadge className={className} size={size} type={props.kind} />;
		case "pricing":
			return (
				<Badge className={className} size={size}>
					{PRICING_LABELS[props.pricing] ?? PRICING_LABELS.unknown}
				</Badge>
			);
		case "sponsored":
			return (
				<Badge className={className} icon={Megaphone} size={size} tone="amber">
					Sponsored
				</Badge>
			);
		case "featured":
			return (
				<Badge className={className} icon={Star} size={size} tone="ink">
					Editor's pick
				</Badge>
			);
		case "verified":
			return <VerifiedBadge className={className} size={size ?? "row"} />;
		default:
			return null;
	}
}
