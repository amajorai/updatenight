import { Badge } from "@updatenight/ui/components/badge";
import { EntryBadge } from "@updatenight/ui/components/entry-badge";
import type { EntryCardLayout } from "@updatenight/ui/components/entry-card";
import type * as React from "react";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { storyCountLabel } from "@/src/lib/publisher-counts";

/**
 * The badges of a publisher card: verified, then its story count. Undefined
 * when there are none, so the card adds no empty badge row.
 */
export function publisherBadges(
	entry: DiscoveryEntry,
	layout: EntryCardLayout
): React.ReactNode {
	if (!(entry.verified || entry.newsCount)) {
		return;
	}
	const size = layout === "grid" ? "picture" : "row";
	return (
		<>
			{entry.verified && <EntryBadge size={size} variant="verified" />}
			{entry.newsCount ? (
				<Badge className="tabular-nums" size={size}>
					{storyCountLabel(entry.newsCount)}
				</Badge>
			) : null}
		</>
	);
}
