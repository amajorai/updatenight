import type { LandingKind } from "@updatenight/types/landings";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { PANEL_HOVER } from "@/src/components/gallery/gallery-classes";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { type ApiEntry, toEntry } from "@/src/lib/directory-entries";
import {
	type LandingEntry,
	landingEntryPath,
	pricingLabel,
} from "@/src/lib/seo/landings";

/** The grid of the directory, so a landing page reads as one of its views. */
export const LANDING_GRID =
	"grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/**
 * The directory card of a landing entry, or null when the API did not answer
 * its card fields (an API older than the web host).
 */
function cardEntry(
	kind: LandingKind,
	item: LandingEntry
): DiscoveryEntry | null {
	const card = item.card;
	if (!card) {
		return null;
	}
	return toEntry({
		_id: card._id,
		brand: card.brand,
		categories: item.categories,
		featured: card.featured,
		github: { pushedAt: card.pushedAt, stars: card.stars },
		kind,
		logo: card.logo,
		name: item.name,
		ogImage: card.ogImage,
		pricing: item.pricing as ApiEntry["pricing"],
		repoUrl: card.repoUrl,
		slug: item.slug,
		sponsored: card.sponsored,
		tagline: item.tagline,
	} as ApiEntry);
}

/** An entry without card fields: its name, tagline and pricing in a frame. */
function PlainEntry({ item, kind }: { item: LandingEntry; kind: LandingKind }) {
	return (
		<Link
			className={cn(PANEL_HOVER, "flex flex-col gap-1 p-4")}
			href={landingEntryPath(kind, item.slug)}
		>
			<span className="font-medium text-[15px] text-foreground">
				{item.name}
			</span>
			{item.tagline && (
				<span className="line-clamp-2 text-[13.5px] text-foreground/60">
					{item.tagline}
				</span>
			)}
			<span className="mt-1 text-[12.5px] text-foreground/60">
				{[pricingLabel(item.pricing), item.publisher?.name]
					.filter(Boolean)
					.join(" · ")}
			</span>
		</Link>
	);
}

/** The entries of a landing page as the cards of the directory. */
export function LandingEntryGrid({
	className,
	items,
	kind,
}: {
	/** Replaces the columns of the directory grid, for a narrower place. */
	className?: string;
	items: LandingEntry[];
	kind: LandingKind;
}) {
	return (
		<div className={className ?? LANDING_GRID}>
			{items.map((item) => {
				const entry = cardEntry(kind, item);
				return entry ? (
					<CatalogEntryCard entry={entry} headingLevel="h3" key={item.slug} />
				) : (
					<PlainEntry item={item} key={item.slug} kind={kind} />
				);
			})}
		</div>
	);
}
