import { getComponentLibraryHref } from "@updatenight/types/component-library";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { CARD_INLINE_LINK } from "@/src/components/card-inline-link";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import type { ListedComponent } from "@/src/lib/directory-entries";

/**
 * A single component in the list of every component: its card, and under it
 * the library it comes from, where a tool card names its maker. The library
 * name opens the library's own gallery.
 */
export function ComponentListCard({ entry, library }: ListedComponent) {
	const card = <CatalogEntryCard entry={entry} />;
	if (!library) {
		return card;
	}
	return (
		<div className="flex min-w-0 flex-col">
			{card}
			<span className="flex min-w-0 items-center pt-1 pl-[50px] text-muted-foreground text-xs">
				<Link
					className={cn(
						CARD_INLINE_LINK,
						"inline-flex min-w-0 items-center gap-1.5 hover:text-foreground"
					)}
					href={getComponentLibraryHref(library.slug)}
				>
					<EntryLogoTile
						className="size-3.5 rounded-full text-[9px]"
						logo={library.logo}
						name={library.name}
					/>
					<span className="sr-only">From the library </span>
					<span className="truncate">{library.name}</span>
				</Link>
			</span>
		</div>
	);
}
