"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { LoopCarousel } from "@updatenight/ui/components/loop-carousel";
import type { CarouselPlace } from "@updatenight/ui/hooks/use-loop-carousel";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ViewMode } from "@/src/lib/discovery-settings";

// Carousel slot: narrower than a 375px phone, fixed from `sm` up.
const CAROUSEL_ITEM = "w-[80vw] max-w-80 shrink-0 sm:w-80";

export function DiscoveryRow({
	title,
	items,
	href,
	badge,
	badgeVariant = "brand",
	place,
	viewMode = "carousel",
}: {
	title?: string;
	items: DiscoveryEntry[];
	href?: string;
	badge?: string;
	badgeVariant?: "brand" | "new" | "category";
	/** Keeps the reader's card in the sideways row on Back and Forward. */
	place?: CarouselPlace;
	viewMode?: ViewMode;
}) {
	if (!items.length) {
		return null;
	}

	// Without a title of its own the row sits right under the page's title.
	const headingLevel = title ? "h3" : "h2";

	const badgeVariantMap = {
		brand: "brand",
		new: "secondary",
		category: "outline",
	} as const;

	const hasHeader = Boolean(title || badge || href);
	const header = hasHeader ? (
		<div className="mb-4 flex items-center gap-2.5">
			{badge && (
				<Badge
					className="rounded-full text-xs"
					variant={badgeVariantMap[badgeVariant]}
				>
					{badge}
				</Badge>
			)}
			{title && (
				<h2 className="font-medium text-[15px] text-foreground tracking-[-0.01em]">
					{title}
				</h2>
			)}
			{href && (
				<Link
					className="ml-auto flex items-center gap-0.5 text-muted-foreground text-xs hover:text-foreground hover:underline"
					href={href}
				>
					View all <ChevronRight className="h-3 w-3" />
				</Link>
			)}
		</div>
	) : null;

	if (viewMode === "grid") {
		return (
			<section className="mb-10">
				{header}
				<div className="grid grid-cols-1 gap-x-5 gap-y-9 md:grid-cols-3 xl:grid-cols-4 min-[480px]:grid-cols-2">
					{items.map((e) => (
						<CatalogEntryCard
							entry={e}
							headingLevel={headingLevel}
							key={e._id}
						/>
					))}
				</div>
			</section>
		);
	}

	if (viewMode === "list") {
		return (
			<section className="mb-10">
				<div className="mx-auto max-w-2xl">
					{header}
					<div className="flex flex-col gap-2">
						{items.map((e) => (
							<CatalogEntryCard
								entry={e}
								headingLevel={headingLevel}
								key={e._id}
								layout="row"
							/>
						))}
					</div>
				</div>
			</section>
		);
	}

	if (viewMode === "masonry") {
		return (
			<section className="mb-10">
				{header}
				<div className="columns-1 gap-4 md:columns-3 lg:columns-4 min-[480px]:columns-2">
					{items.map((e) => (
						<div className="mb-4 break-inside-avoid" key={e._id}>
							<CatalogEntryCard entry={e} headingLevel={headingLevel} />
						</div>
					))}
				</div>
			</section>
		);
	}

	// carousel (default)
	return (
		<section className="group/row relative mb-10">
			{header}
			<LoopCarousel
				itemClassName={CAROUSEL_ITEM}
				items={items}
				place={place}
				renderItem={(e) => (
					<CatalogEntryCard
						className="h-full"
						entry={e}
						headingLevel={headingLevel}
						priority={!title && e === items[0]}
					/>
				)}
			/>
		</section>
	);
}
