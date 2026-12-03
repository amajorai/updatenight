"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight, ArrowUpRight, Newspaper } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import {
	OutletLink,
	OutletPicture,
	outletName,
	outletPictureUrl,
} from "@/src/components/news/outlet-link";
import { formatNewsDate, sourceHost, withRef } from "@/src/lib/news";

/**
 * One row of the home feed: who on the left, what they say on the right.
 * Rows have no frame and no rule between them; the space does that.
 */
export const FEED_ROW = "relative flex gap-3 rounded-2xl px-4 py-4 sm:px-5";

/** The first line of a row: a name, then quieter facts after it. */
export const FEED_ROW_HEAD =
	"flex min-w-0 items-center gap-1.5 text-[15px] leading-5";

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
 * person's picture would be, then the story as a small clipping with its
 * headline, two lines of summary and a thumbnail. The whole row opens it.
 */
export function FeedNewsCard({
	priority,
	story,
}: {
	/** Load the picture at once: for the first story, which is on screen. */
	priority?: boolean;
	story: NewsStory;
}) {
	// A picture that fails to load leaves the clipping as words only, not
	// a broken-image mark.
	const [broken, setBroken] = useState(false);
	const picture = broken ? undefined : story.image;
	const date = formatNewsDate(story.postedAt);
	const host = sourceHost(story.sourceUrl);
	return (
		<article
			className={`${FEED_ROW} group/row transition-colors duration-200 hover:bg-frame/60`}
		>
			<SourceTile story={story} />
			<div className="min-w-0 flex-1">
				<p className={FEED_ROW_HEAD}>
					<OutletLink className="font-semibold text-foreground" story={story} />
					<NewsMark />
					{date && (
						<time
							className="shrink-0 text-[14px] text-foreground/45"
							dateTime={story.postedAt}
						>
							{date}
						</time>
					)}
				</p>
				<div className="mt-2.5 rounded-2xl bg-frame p-3.5 transition-colors duration-200 group-hover/row:bg-frame-hover sm:p-4">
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
									"relative col-start-2 h-[66px] w-[88px] shrink-0 self-start overflow-hidden rounded-xl bg-background sm:h-[84px] sm:w-28",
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
						<p className="mt-3 flex items-center gap-1 font-medium text-[13px] text-foreground/70">
							<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
							<span className="truncate">{host}</span>
						</p>
					)}
				</div>
			</div>
		</article>
	);
}

/**
 * One headline of the digest: source picture, headline, and the source at
 * the end. The headline link stretches over the line; the source links its
 * outlet above it, so no link sits inside another.
 */
function DigestLine({ story }: { story: NewsStory }) {
	return (
		<li className="relative flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition-colors duration-150 hover:bg-frame-hover sm:items-center">
			{outletPictureUrl(story) ? (
				<OutletPicture
					className="mt-0.5 size-4 shrink-0 rounded-[4px] sm:mt-0 dark:bg-white"
					size={16}
					story={story}
				/>
			) : (
				<span aria-hidden="true" className="size-4 shrink-0" />
			)}
			<a
				className="line-clamp-2 min-w-0 flex-1 text-[14.5px] text-foreground leading-snug outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring sm:line-clamp-1"
				href={withRef(story.sourceUrl)}
				rel="noopener noreferrer"
				target="_blank"
			>
				{story.title}
				<span className="sr-only"> (opens in a new tab)</span>
			</a>
			<OutletLink
				className="hidden max-w-36 shrink-0 text-[12.5px] text-foreground/45 sm:inline-flex"
				story={story}
			/>
		</li>
	);
}

/**
 * The stories the feed has no room for, folded into one row: a headline a
 * line, each opening its story, and the way to the news page under them.
 */
export function FeedNewsDigest({ stories }: { stories: NewsStory[] }) {
	const sources = new Set(stories.map(outletName)).size;
	return (
		<article className={FEED_ROW}>
			{/* Two sheets, one behind the other: more than one story. */}
			<span aria-hidden="true" className="relative size-10 shrink-0">
				<span className="absolute inset-0 translate-x-1 -translate-y-1 rounded-[10px] bg-frame" />
				<span className="relative flex size-10 items-center justify-center rounded-[10px] bg-frame-hover text-foreground/70">
					<Newspaper className="size-5" strokeWidth={1.8} />
				</span>
			</span>
			<div className="min-w-0 flex-1">
				<h3 className={FEED_ROW_HEAD}>
					<span className="shrink-0 font-semibold text-foreground">
						{stories.length} more stories
					</span>
					<span className="truncate font-normal text-[14px] text-foreground/45">
						from{" "}
						{sources === 1 && stories[0]
							? outletName(stories[0])
							: `${sources} sources`}
					</span>
				</h3>
				<div className="mt-2.5 rounded-2xl bg-frame p-1.5">
					<ul>
						{stories.map((story) => (
							<DigestLine key={story._id} story={story} />
						))}
					</ul>
					<Link
						className="un-more mt-0.5 flex items-center gap-1 rounded-xl px-2.5 py-2 font-medium text-[13px] text-foreground/70 outline-none transition-colors duration-150 hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href="/news"
					>
						All news
						<ArrowRight aria-hidden="true" className="size-3.5" />
					</Link>
				</div>
			</div>
		</article>
	);
}
