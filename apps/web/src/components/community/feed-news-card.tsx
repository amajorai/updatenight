"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Newspaper } from "lucide-react";
import { useMemo } from "react";
import {
	CARD_MENU_TRIGGER,
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import type { NewsStory } from "@/src/components/news/news-card";
import {
	OutletLink,
	OutletPicture,
	outletName,
	outletPictureUrl,
} from "@/src/components/news/outlet-link";
import { OriginMark } from "@/src/components/origin-mark";
import { TimeAgo } from "@/src/components/time-ago";
import { useCardSignals } from "@/src/lib/for-you-signals";
import { storyMedia } from "@/src/lib/media";
import { newsItemPath, sourceHost, withRef } from "@/src/lib/news";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { newsShareSubject } from "@/src/lib/share/subjects";
import { AttachmentCarousel } from "./attachment-carousel/attachment-carousel";
import { ItemActions } from "./item-actions";

/**
 * One row of the home feed: who on the left, what they say on the right.
 * Rows have no frame and no rule between them; the space does that.
 */
export const FEED_ROW = "relative flex gap-3 rounded-2xl px-4 py-4 sm:px-5";

/** The first line of a row: a name, then quieter facts after it. */
export const FEED_ROW_HEAD =
	"flex min-w-0 items-center gap-1.5 text-[15px] leading-5";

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
 * The picture of a source in a soft square, edge to edge with no margin round
 * it, as a person's picture fills its circle: news is square, people round.
 * Like a person's picture it opens the profile, for the mouse only; the name
 * beside it is the link for the keyboard and screen readers.
 */
function SourceTile({ story }: { story: NewsStory }) {
	return (
		<OutletLink
			className="flex size-10 shrink-0 justify-center overflow-hidden rounded-[10px] bg-frame transition-colors duration-200 before:hidden group-hover/row:bg-frame-hover"
			mouseOnly
			story={story}
		>
			{outletPictureUrl(story) ? (
				<OutletPicture
					className="size-10 rounded-[10px] bg-white object-cover"
					iconSize={128}
					size={40}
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
 * person's picture would be, then the story's pictures and videos on top
 * (a stack, like a post's photos, where a video plays muted while it is in
 * front), then its headline, two lines of summary and the site it links to.
 * No box around it. The rest of the row opens the story.
 */
export function FeedNewsCard({
	authenticated,
	priority,
	reason,
	story,
	surface = "feed",
}: {
	/**
	 * Whether the viewer is signed in. Given in the feed, where a story takes
	 * likes and replies like a post; left out, the row has no actions.
	 */
	authenticated?: boolean;
	/** Load the first picture at once: for the first story, which is on screen. */
	priority?: boolean;
	/** Why For you shows the story, said in the row's menu. */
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
	const signals = useCardSignals({ id: story._id, type: "news" });
	const media = useMemo(() => storyMedia(story), [story]);
	const share = useMemo(() => newsShareSubject(story), [story]);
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
			onClickCapture={signals.onClickCapture}
			ref={signals.ref}
		>
			<SourceTile story={story} />
			<div className="min-w-0 flex-1">
				<div className={FEED_ROW_HEAD}>
					<OutletLink className="font-semibold text-foreground" story={story} />
					<NewsMark />
					<OriginMark origin={story.origin} variant="pill" />
					<TimeAgo
						className="text-[14px] text-foreground/45"
						value={story.postedAt}
					/>
					<CardFeedbackMenu
						className={FEED_ROW_MENU}
						feedback={feedback}
						label="More for this story"
						reason={reason}
						report={{ noun: "story", targetId: story._id, targetType: "news" }}
					/>
				</div>
				{media.length > 0 && (
					// Over the row's link, so a tap on the media opens the media.
					<div className="relative z-[1] mt-3 mb-3">
						<AttachmentCarousel
							author={outletName(story)}
							eager={priority}
							photos={media}
						/>
					</div>
				)}
				<h3 className="mt-1.5 line-clamp-3 min-w-0 text-pretty font-semibold text-[16px] text-foreground leading-snug">
					<a
						className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
						href={withRef(story.sourceUrl)}
						rel="noopener noreferrer"
						target="_blank"
					>
						<HoverPreview target={{ id: story._id, type: "news" }}>
							{story.title}
						</HoverPreview>
						<span className="sr-only"> (opens in a new tab)</span>
					</a>
				</h3>
				{story.summary && (
					<p className="mt-1 line-clamp-2 text-[14px] text-foreground/55 leading-[1.45]">
						{story.summary}
					</p>
				)}
				{host && (
					<p className="mt-2.5 flex items-center gap-1 font-medium text-[13px] text-foreground/55 transition-colors duration-200 group-hover/row:text-foreground">
						<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
						<span className="truncate">{host}</span>
					</p>
				)}
				{authenticated !== undefined && (
					<ItemActions
						authenticated={authenticated}
						href={newsItemPath(story._id)}
						id={story._id}
						share={share}
						type="news"
					/>
				)}
				<MoreLikeThisNote className="mt-2.5" feedback={feedback} />
			</div>
		</article>
	);
}
