"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Newspaper } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import {
	CARD_MENU_TRIGGER,
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import type { NewsStory } from "@/src/components/news/news-card";
import {
	OutletLink,
	OutletPicture,
	outletPictureUrl,
} from "@/src/components/news/outlet-link";
import { TimeAgo } from "@/src/components/time-ago";
import { sourceHost, withRef } from "@/src/lib/news";
import type { CardFeedbackSurface } from "@/src/lib/self-library";

/**
 * One row of the home feed: who on the left, what they say on the right.
 * Rows have no frame and no rule between them; the space does that.
 */
export const FEED_ROW = "relative flex gap-3 rounded-2xl px-4 py-4 sm:px-5";

/** The first line of a row: a name, then quieter facts after it. */
export const FEED_ROW_HEAD =
	"flex min-w-0 items-center gap-1.5 text-[15px] leading-5";

/** Why For you shows a row, in a quiet line over it; nothing without one. */
export function FeedReason({ reason }: { reason?: string }) {
	if (!reason) {
		return null;
	}
	return (
		<p className="mb-1 truncate text-[12.5px] text-foreground/50 leading-5">
			{reason}
		</p>
	);
}

/** The "..." of a feed row, at the end of its first line, over the row link. */
export const FEED_ROW_MENU = `${CARD_MENU_TRIGGER} relative z-10 -my-1.5 -mr-1.5 ml-auto`;

/** The word that says a row is news, with the drifting accent dot. */
function NewsMark() {
	return (
		<span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full bg-frame px-2 font-medium text-[11.5px] text-foreground/65 transition-colors duration-200 group-hover/row:bg-frame-hover">
			<span aria-hidden="true" className="size-1.5 rounded-full accent-drift" />
			News
		</span>
	);
}

/**
 * The picture of a source in a soft square: news is square, people round.
 * Like a person's picture it opens the profile, for the mouse only; the name
 * beside it is the link for the keyboard and screen readers.
 */
function SourceTile({ story }: { story: NewsStory }) {
	return (
		<OutletLink
			className="flex size-10 shrink-0 justify-center rounded-[10px] bg-frame transition-colors duration-200 before:hidden group-hover/row:bg-frame-hover"
			mouseOnly
			story={story}
		>
			{outletPictureUrl(story) ? (
				<OutletPicture
					className="size-5 rounded-[5px] dark:bg-white"
					size={20}
					story={story}
				/>
			) : (
				<Newspaper className="size-5 text-foreground/50" strokeWidth={1.8} />
			)}
		</OutletLink>
	);
}

/**
 * A news story in the home feed, as a row like a post: the source where a
 * person's picture would be, then the story as plain words (its headline
 * and two lines of summary) with a small picture beside them and the site
 * it links to under them. No box around it. The whole row opens it.
 */
export function FeedNewsCard({
	priority,
	reason,
	story,
	surface = "feed",
}: {
	/** Load the picture at once: for the first story, which is on screen. */
	priority?: boolean;
	/** Why For you shows the story, e.g. "From The Verge, which you follow". */
	reason?: string;
	story: NewsStory;
	/** Where the row is, for the card actions. */
	surface?: CardFeedbackSurface;
}) {
	const feedback = useCardFeedback(
		{
			categories: story.category ? [story.category] : undefined,
			id: story._id,
			name: story.title,
			outletSlug: story.outlet?.slug,
			type: "news",
		},
		surface
	);
	// A picture that fails to load leaves the clipping as words only, not
	// a broken-image mark.
	const [broken, setBroken] = useState(false);
	const picture = broken ? undefined : story.image;
	const host = sourceHost(story.sourceUrl);
	if (feedback.gone) {
		return null;
	}
	return (
		<article
			className={cn(
				FEED_ROW,
				"group/row transition-colors duration-200 hover:bg-frame/60",
				feedbackMotion(feedback)
			)}
		>
			<SourceTile story={story} />
			<div className="min-w-0 flex-1">
				<FeedReason reason={reason} />
				<div className={FEED_ROW_HEAD}>
					<OutletLink className="font-semibold text-foreground" story={story} />
					<NewsMark />
					<TimeAgo
						className="text-[14px] text-foreground/45"
						value={story.postedAt}
					/>
					<CardFeedbackMenu
						className={FEED_ROW_MENU}
						feedback={feedback}
						label="More for this story"
					/>
				</div>
				<div className="mt-1.5">
					<div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3.5 gap-y-2">
						<h3
							className={cn(
								"line-clamp-3 min-w-0 text-pretty font-semibold text-[16px] text-foreground leading-snug",
								// On a phone the headline takes the whole width, and the
								// picture sits beside the summary under it.
								picture && story.summary && "col-span-2 sm:col-span-1",
								!picture && "col-span-2"
							)}
						>
							<a
								className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
								href={withRef(story.sourceUrl)}
								rel="noopener noreferrer"
								target="_blank"
							>
								{story.title}
								<span className="sr-only"> (opens in a new tab)</span>
							</a>
						</h3>
						{picture && (
							<div
								className={cn(
									"relative col-start-2 h-[66px] w-[88px] shrink-0 self-start overflow-hidden rounded-xl bg-frame sm:h-[84px] sm:w-28",
									story.summary
										? "row-start-2 sm:row-span-2 sm:row-start-1"
										: "row-start-1"
								)}
							>
								<Image
									alt=""
									className="object-cover"
									fill
									onError={() => setBroken(true)}
									priority={priority}
									sizes="112px"
									src={picture}
								/>
							</div>
						)}
						{story.summary && (
							<p
								className={cn(
									"self-start text-[14px] text-foreground/55 leading-[1.45]",
									picture
										? "col-start-1 row-start-2 line-clamp-3 sm:line-clamp-2"
										: "col-span-2 line-clamp-2"
								)}
							>
								{story.summary}
							</p>
						)}
					</div>
					{host && (
						<p className="mt-2.5 flex items-center gap-1 font-medium text-[13px] text-foreground/55 transition-colors duration-200 group-hover/row:text-foreground">
							<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
							<span className="truncate">{host}</span>
						</p>
					)}
					<MoreLikeThisNote className="mt-2.5" feedback={feedback} />
				</div>
			</div>
		</article>
	);
}
