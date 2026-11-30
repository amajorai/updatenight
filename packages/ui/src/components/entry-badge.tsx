import type { CatalogEntryKind, PricingTier } from "@updatenight/types";
import { BadgeCheck } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils";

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

export type EntryBadgeVariant =
	| "kind"
	| "pricing"
	| "sponsored"
	| "featured"
	| "verified"
	| "new";

// Every pair keeps small text at about 4.5:1 or better on the card surface in
// both themes: 700 shades on light, 300 shades on dark.
const PRICING_STYLES: Record<PricingTier, string> = {
	free: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
	freemium: "bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300",
	paid: "bg-amber-500/10 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300",
	"open-source":
		"bg-violet-500/10 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300",
	unknown: "bg-muted text-muted-foreground",
};

const VARIANT_STYLES: Record<Exclude<EntryBadgeVariant, "pricing">, string> = {
	kind: "border border-border bg-background/60 text-foreground",
	featured: "bg-primary text-primary-foreground",
	sponsored:
		"bg-amber-500/15 text-amber-800 ring-1 ring-amber-600/25 ring-inset dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-300/25",
	verified: "bg-sky-500/10 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300",
	new: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
};

const BASE =
	"inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 font-medium text-xs leading-none";

type EntryBadgeProps = Omit<React.ComponentProps<"span">, "children"> &
	(
		| { variant: "kind"; kind: CatalogEntryKind }
		| { variant: "pricing"; pricing: PricingTier }
		| { variant: "sponsored" | "featured" | "verified" | "new" }
	);

function badgeLabel(props: EntryBadgeProps): string {
	switch (props.variant) {
		case "kind":
			return ENTRY_KIND_LABELS[props.kind] ?? props.kind;
		case "pricing":
			return PRICING_LABELS[props.pricing] ?? PRICING_LABELS.unknown;
		case "sponsored":
			return "Sponsored";
		case "featured":
			return "Featured";
		case "verified":
			return "Verified";
		case "new":
			return "New";
		default:
			return "";
	}
}

function badgeStyle(props: EntryBadgeProps): string {
	if (props.variant === "pricing") {
		return PRICING_STYLES[props.pricing] ?? PRICING_STYLES.unknown;
	}
	return VARIANT_STYLES[props.variant];
}

/** One badge for every entry fact shown on cards and detail pages. */
export function EntryBadge(props: EntryBadgeProps) {
	const label = badgeLabel(props);
	const style = badgeStyle(props);
	const {
		className,
		variant,
		kind: _kind,
		pricing: _pricing,
		...rest
	} = props as EntryBadgeProps & { kind?: unknown; pricing?: unknown };
	return (
		<span
			className={cn(BASE, style, className)}
			data-slot="entry-badge"
			data-variant={variant}
			{...rest}
		>
			{variant === "verified" && (
				<BadgeCheck aria-hidden="true" className="size-3" />
			)}
			{label}
		</span>
	);
}
