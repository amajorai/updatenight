"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ChevronDown } from "lucide-react";
import {
	badgeImageUrl,
	badgeLinkUrl,
	embedFrameUrl,
	embedLinkUrl,
	LISTING_LABELS,
	type ListingKind,
} from "@/src/lib/share/embed";
import { BadgePanel } from "./badge-panel";
import { EmbedPanel } from "./embed-panel";

export interface ListingPromoteProps {
	className?: string;
	/** Open from the start (the publisher dashboard). */
	defaultOpen?: boolean;
	kind: ListingKind;
	logo?: string;
	name: string;
	/** Real saves; the badge offers a count only when there are some. */
	saves?: number;
	slug: string;
	/** The summary line. */
	summary?: string;
	tagline?: string;
}

/**
 * "Add a badge to your site" and "Embed a card" for one listing, folded away
 * under one line so the page stays about the listing. Works without script
 * (a details element); the panels need it only to switch options and copy.
 */
export function ListingPromote({
	className,
	kind,
	logo,
	name,
	saves,
	slug,
	tagline,
	defaultOpen = false,
	summary = "Is this yours? Add a badge or a card to your site",
}: ListingPromoteProps) {
	return (
		<details className={cn("group/promote", className)} open={defaultOpen}>
			<summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full px-1 py-1 font-medium text-foreground/60 text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/40 [&::-webkit-details-marker]:hidden">
				{summary}
				<ChevronDown
					aria-hidden="true"
					className="size-4 transition-transform group-open/promote:rotate-180"
				/>
			</summary>
			<div className="mt-4 grid gap-4 lg:grid-cols-2">
				<BadgePanel
					badgeUrl={(options) => badgeImageUrl(kind, slug, options)}
					count={saves && saves > 0 ? saves : undefined}
					countLabel="saves"
					name={name}
					pageUrl={badgeLinkUrl(kind, slug)}
				/>
				<EmbedPanel
					entry={{
						name,
						tagline,
						logo,
						kindLabel: LISTING_LABELS[kind],
						href: embedLinkUrl(kind, slug),
					}}
					frameUrl={(theme) => embedFrameUrl(kind, slug, theme)}
				/>
			</div>
		</details>
	);
}
