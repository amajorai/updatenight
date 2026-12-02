import Image from "next/image";
import type { NewsStory } from "@/src/components/news/news-card";
import { formatNewsDate, sourceIconUrl, withRef } from "@/src/lib/news";

/**
 * A news story between the posts of the home feed. Posts sit in soft frames;
 * a story has none: a full-width picture, a serif headline and a "News" mark
 * with the drifting accent dot, so it reads as news at a glance.
 */
export function FeedNewsCard({
	priority,
	story,
}: {
	/** Load the picture at once: for the first story, which is on screen. */
	priority?: boolean;
	story: NewsStory;
}) {
	const icon = sourceIconUrl(story.sourceUrl);
	const date = formatNewsDate(story.postedAt);
	return (
		<article className="group/news relative py-2">
			<p className="flex min-w-0 items-center gap-2 text-[12.5px] text-foreground/50">
				<span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-foreground uppercase tracking-[0.12em]">
					<span
						aria-hidden="true"
						className="size-2 rounded-full accent-drift"
					/>
					News
				</span>
				<span aria-hidden="true">·</span>
				{icon && (
					// biome-ignore lint/performance/noImgElement: 14px site icon
					<img
						alt=""
						className="size-3.5 shrink-0 rounded-sm"
						height={14}
						loading="lazy"
						src={icon}
						width={14}
					/>
				)}
				<span className="truncate">{story.sourceName}</span>
				{date && (
					<>
						<span aria-hidden="true">·</span>
						<time className="shrink-0" dateTime={story.postedAt}>
							{date}
						</time>
					</>
				)}
			</p>
			{story.image && (
				<div className="relative mt-3 aspect-[40/21] overflow-hidden rounded-2xl bg-frame">
					<Image
						alt=""
						className="object-cover transition-transform duration-500 ease-out group-hover/news:scale-[1.02]"
						fill
						priority={priority}
						sizes="(min-width: 768px) 720px, 100vw"
						src={story.image}
					/>
				</div>
			)}
			<h3 className="mt-3 font-display font-normal text-[26px] text-foreground leading-[1.08] tracking-[-0.01em] sm:text-[30px]">
				<a
					className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover/news:underline group-hover/news:decoration-1 group-hover/news:underline-offset-4"
					href={withRef(story.sourceUrl)}
					rel="noopener noreferrer"
					target="_blank"
				>
					{story.title}
					<span className="sr-only"> (opens in a new tab)</span>
				</a>
			</h3>
			{story.summary && (
				<p className="mt-2 line-clamp-3 text-[14.5px] text-foreground/60 leading-relaxed">
					{story.summary}
				</p>
			)}
		</article>
	);
}
