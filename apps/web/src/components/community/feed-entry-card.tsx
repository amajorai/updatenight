"use client";

import { entryLogoSrc } from "@updatenight/ui/lib/entry-logo";
import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { PickLogo } from "@/src/components/onboarding/pick-tile";
import { type DiscoveryEntry, entryHref } from "@/src/lib/catalog-entry";
import { useCardSignals } from "@/src/lib/for-you-signals";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { FEED_ROW, FEED_ROW_HEAD, FEED_ROW_MENU } from "./feed-news-card";
import { ItemActions } from "./item-actions";

/** What a catalog entry is, in a word, on its feed row. */
const KIND_WORD: Record<DiscoveryEntry["kind"], string> = {
	component: "Component",
	"component-library": "Components",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

/**
 * The logo of an entry: its maker's, else its own, else the owner of its
 * repository.
 */
export function entryLogoUrl(entry: DiscoveryEntry): string | undefined {
	return entryLogoSrc(
		{
			brandLogo: entry.brand?.logo,
			entryLogo: entry.logo,
			githubOwner: entry.github?.repo.owner,
		},
		96
	);
}

/**
 * A catalog entry in the For you feed, as a row like a story: the logo where
 * a person's picture would be, the name, what it is and its tagline, and its
 * own picture beside them. The whole row opens its page; the "..." takes
 * "Not interested" and "More like this".
 */
export function FeedEntryCard({
	authenticated,
	entry,
	reason,
	surface = "for-you",
}: {
	/**
	 * Whether the viewer is signed in. Given in the feed, where an entry takes
	 * likes and replies like a post; left out, the row has no actions.
	 */
	authenticated?: boolean;
	entry: DiscoveryEntry;
	/** Why For you shows it, e.g. "Because you love Cursor": in the row's menu. */
	reason?: string;
	surface?: CardFeedbackSurface;
}) {
	const feedback = useCardFeedback(
		{
			categories: entry.categories,
			id: entry._id,
			kind: entry.kind,
			name: entry.name,
			type: "entry",
		},
		surface
	);
	const signals = useCardSignals({ id: entry._id, type: "entry" });
	const [broken, setBroken] = useState(false);
	const [logoBroken, setLogoBroken] = useState(false);
	if (feedback.gone) {
		return null;
	}
	const logo = logoBroken ? undefined : entryLogoUrl(entry);
	const picture = broken ? undefined : entry.ogImage;
	return (
		<article
			className={cn(
				FEED_ROW,
				"group/row transition-colors duration-200 hover:bg-frame/60",
				feedbackMotion(feedback)
			)}
			onClickCapture={signals.onClickCapture}
			ref={signals.ref}
		>
			{logo ? (
				<PickLogo
					bleed
					candidate={{ logo }}
					className="size-10 rounded-[10px]"
					onBroken={() => setLogoBroken(true)}
				/>
			) : (
				<span
					aria-hidden="true"
					className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-frame font-medium text-foreground/60"
				>
					{entry.name.charAt(0).toUpperCase()}
				</span>
			)}
			<div className="min-w-0 flex-1">
				<div className={FEED_ROW_HEAD}>
					<h3 className="min-w-0 truncate font-semibold text-foreground">
						<Link
							className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
							href={entryHref(entry)}
						>
							{entry.kind === "component" ? (
								entry.name
							) : (
								<HoverPreview
									target={{ kind: entry.kind, slug: entry.slug, type: "entry" }}
								>
									{entry.name}
								</HoverPreview>
							)}
						</Link>
					</h3>
					<span className="inline-flex h-5 shrink-0 items-center rounded-full bg-frame px-2 font-medium text-[11.5px] text-foreground/65 transition-colors duration-200 group-hover/row:bg-frame-hover">
						{KIND_WORD[entry.kind]}
					</span>
					<CardFeedbackMenu
						className={FEED_ROW_MENU}
						feedback={feedback}
						label={`More for ${entry.name}`}
						reason={reason}
						report={{
							noun: entry.kind === "tool" ? "tool" : "listing",
							targetId: entry._id,
							targetType: "entry",
						}}
					/>
				</div>
				<div className="mt-1.5 flex items-start gap-3.5">
					<p className="line-clamp-3 min-w-0 flex-1 text-[14px] text-foreground/60 leading-[1.45] sm:line-clamp-2">
						{entry.tagline}
					</p>
					{picture && (
						<div className="relative h-[52px] w-[88px] shrink-0 overflow-hidden rounded-xl bg-frame sm:h-[60px] sm:w-28">
							<Image
								alt=""
								className="object-cover object-top"
								fill
								onError={() => setBroken(true)}
								sizes="112px"
								src={picture}
							/>
						</div>
					)}
				</div>
				{authenticated !== undefined && (
					<ItemActions
						authenticated={authenticated}
						author={{ handle: "", name: entry.name }}
						id={entry._id}
						title={entry.name}
						type="entry"
					/>
				)}
				<MoreLikeThisNote className="mt-2.5" feedback={feedback} />
			</div>
		</article>
	);
}
