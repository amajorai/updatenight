import {
	LANDING_LIST_PATHS,
	type LandingKind,
} from "@updatenight/types/landings";
import { formatTime } from "@updatenight/ui/lib/time-zone";
import type { LandingEntry } from "./landings-readers";

/**
 * The words the landing pages share: names of the kinds, of a price, of what
 * is known about the source code, and the facts of a list of entries in one
 * sentence. Re-exported from landings.ts; import from there.
 */

export const LANDING_LABELS: Record<
	LandingKind,
	{ list: string; plural: string; singular: string }
> = {
	tool: { list: "Tools", plural: "tools", singular: "tool" },
	skill: {
		list: "Agent skills",
		plural: "agent skills",
		singular: "agent skill",
	},
	mcp: { list: "MCP servers", plural: "MCP servers", singular: "MCP server" },
};

/** "a", "a and b", "a, b and c". */
export function joinNames(names: readonly string[]): string {
	if (names.length <= 1) {
		return names[0] ?? "";
	}
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** 12345 as "12,345". */
export function numberText(value: number): string {
	return value.toLocaleString("en-US");
}

const PRICING_LABELS: Record<string, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
};

/** Label of a pricing tier; "Not stated" for unknown or missing tiers. */
export function pricingLabel(pricing: string): string {
	return PRICING_LABELS[pricing] ?? "Not stated";
}

/** What the listing says about the source code, nothing more. */
export function sourceLabel(
	entry: Pick<LandingEntry, "hasRepo" | "openSource">
) {
	if (entry.openSource) {
		return "Open source";
	}
	return entry.hasRepo ? "Public repository" : "Not listed";
}

/** Site path of an entry page of a landing kind. */
export function landingEntryPath(kind: LandingKind, slug: string): string {
	return `${LANDING_LIST_PATHS[kind]}/${encodeURIComponent(slug)}`;
}

/** "Updated 2 Jan 2027.", or nothing without a date. */
export function updatedSentence(date: string | null): string {
	const day = formatTime(date, "date", "UTC");
	return day ? `Updated ${day}.` : "";
}

export interface PricingCounts {
	free: number;
	freemium: number;
	openSource: number;
	paid: number;
}

/** "9 open source, 3 free and 2 with a free plan"; only what there is. */
export function pricingSummary(counts: PricingCounts): string {
	return joinNames(
		[
			[counts.openSource, "open source"] as const,
			[counts.free, "free"] as const,
			[counts.freemium, "with a free plan"] as const,
			[counts.paid, "paid"] as const,
		]
			.filter(([count]) => count > 0)
			.map(([count, label]) => `${numberText(count)} ${label}`)
	);
}

/** The pricing tiers of the entries a page shows. */
export function pricingCounts(
	items: readonly Pick<LandingEntry, "pricing">[]
): PricingCounts {
	const priced = (pricing: string) =>
		items.filter((item) => item.pricing === pricing).length;
	return {
		free: priced("free"),
		freemium: priced("freemium"),
		openSource: priced("open-source"),
		paid: priced("paid"),
	};
}

/** Sentences as one text; empty ones are left out. */
export function sentences(...parts: string[]): string {
	return parts.filter(Boolean).join(" ");
}
