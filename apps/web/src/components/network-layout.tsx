"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { PostVisitTracker } from "@/src/components/community/insights/post-visit-tracker";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { SidePanelButton } from "@/src/components/shell/side-panel-button";
import { StickyRail } from "@/src/components/shell/sticky-rail";
import { openSearch } from "@/src/lib/search-events";

/** The section a page belongs to: the feed, or one of the community lists. */
export type NetworkSection =
	| "events"
	| "home"
	| "jobs"
	| "launches"
	| "leaderboard"
	| "projects"
	| "stacks"
	| "talent";

/** The search of the site, as the first thing of the right column. */
function RailSearch() {
	return (
		<button
			className="flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-full bg-frame px-4 text-left text-[14.5px] text-foreground/60 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			onClick={openSearch}
			type="button"
		>
			<Search aria-hidden="true" className="size-4 shrink-0" />
			<span className="min-w-0 flex-1 truncate">Search Update Night</span>
		</button>
	);
}

/**
 * The feed and community pages: a centre column and a right column beside
 * it, as on X. With the rail of the site on the left that makes three
 * columns. Both sit in the one page frame, so the feed starts on the same
 * line as every other page and the right column ends on its right line.
 * The right column shows from 1280px at one width, 350px, so its cards are
 * as wide on a laptop as on a big screen; under that the centre column keeps
 * the reading width on the left line of the frame. On phones a button at the
 * top opens the cards of the right column in a drawer; the search is in the
 * tab bar there, so a page with the search alone has no button.
 */
export function NetworkLayout({
	active,
	children,
	rightRail,
	wideRail,
}: {
	active: NetworkSection;
	children: ReactNode;
	rightRail?: ReactNode;
	/** For the right column alone: a page shows it in place on small screens. */
	wideRail?: ReactNode;
}) {
	return (
		<div
			className={cn(PAGE_FRAME, PAGE_TOP, "flex gap-8 pb-16 xl:gap-10")}
			data-section={active}
		>
			<PostVisitTracker />
			<div className="w-full min-w-0 max-w-3xl flex-1 xl:max-w-none">
				<SidePanelButton>{rightRail}</SidePanelButton>
				{children}
			</div>
			<aside
				aria-label="Side panel"
				className="hidden w-[350px] shrink-0 xl:block"
			>
				<StickyRail className="space-y-4">
					<RailSearch />
					{wideRail}
					{rightRail}
				</StickyRail>
			</aside>
		</div>
	);
}
