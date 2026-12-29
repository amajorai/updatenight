import type { NewsMedia } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import { cn } from "@updatenight/ui/lib/utils";
import { MetaParts } from "@/src/components/meta-parts";
import { PickImage } from "@/src/components/newsletter/pick-image";
import { curatedOrigin, OriginMark } from "@/src/components/origin-mark";
import { TimeAgo } from "@/src/components/time-ago";
import { storyMedia } from "@/src/lib/media";
import { NEWS_CATEGORY_LABELS, withRef } from "@/src/lib/news";
import { NewsRowActions } from "./news-row-actions";
import {
	OutletLink,
	OutletPicture,
	outletName,
	type StorySource,
} from "./outlet-link";
import { StoryMotion } from "./story-motion";

export interface NewsStory extends StorySource {
	_id: string;
	category?: string;
	image?: string;
	/** Every picture and video of the story; older stories have only `image`. */
	media?: NewsMedia[];
	/** "curated" when a person shared it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	postedAt: string;
	summary: string;
	title: string;
}

type StoryHeading = "h2" | "h3";

/**
 * A tile with the picture and name of the story's source, for a story without
 * a picture. It is no link: the line under it already links the outlet.
 */
function SourceTile({ story }: { story: NewsStory }) {
	return (
		<div className="flex size-full flex-col items-center justify-center gap-3 bg-frame px-6 text-center">
			<OutletPicture
				className="size-12 rounded-[22%] ring-1 ring-black/5"
				iconSize={128}
				size={48}
				story={story}
			/>
			<span className="line-clamp-2 font-display text-2xl text-frame-ink/80 leading-none">
				{outletName(story)}
			</span>
		</div>
	);
}

/** The picture of the story, or its source tile when it has none or it fails. */
function StoryPicture({
	priority,
	sizes,
	story,
}: {
	priority?: boolean;
	sizes: string;
	story: NewsStory;
}) {
	// The story's first picture or video; the feed shows all of them.
	const first = storyMedia(story)[0];
	if (first && first.kind !== "image") {
		return <StoryMotion photo={first} />;
	}
	if (first) {
		return (
			<PickImage
				fallback={<SourceTile story={story} />}
				fetchPriority={priority ? "high" : undefined}
				priority={priority}
				sizes={sizes}
				src={first.url}
			/>
		);
	}
	return <SourceTile story={story} />;
}

function StoryMeta({
	className,
	story,
}: {
	className?: string;
	story: NewsStory;
}) {
	return (
		<p
			className={cn(
				"flex min-w-0 items-center gap-1.5 text-[12.5px] text-foreground/50",
				className
			)}
		>
			<MetaParts>
				<OutletLink
					className="gap-1.5"
					icon={{ className: "size-3.5 shrink-0 rounded-sm", size: 14 }}
					story={story}
				/>
				<TimeAgo value={story.postedAt} />
				{curatedOrigin(story.origin) && <OriginMark origin={story.origin} />}
			</MetaParts>
		</p>
	);
}

/** The title links the source and stretches over the whole story. */
function StoryLink({ story }: { story: NewsStory }) {
	return (
		<a
			className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
			href={withRef(story.sourceUrl)}
			rel="noopener noreferrer"
			target="_blank"
		>
			{story.title}
			<span className="sr-only"> (opens in a new tab)</span>
		</a>
	);
}

/**
 * A news story in the grid: the picture edge to edge, then the text. The
 * title is an h2 on the news page and an h3 under a section heading.
 */
export function NewsCard({
	headingLevel: Heading = "h2",
	story,
}: {
	headingLevel?: StoryHeading;
	story: NewsStory;
}) {
	const kind =
		story.category && story.category !== "other"
			? NEWS_CATEGORY_LABELS[story.category]
			: undefined;
	return (
		<article className="group/news relative flex flex-col">
			<div className={CARD_PICTURE}>
				<div className="size-full transition-transform duration-500 ease-out group-hover/news:scale-[1.03]">
					<StoryPicture
						sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
						story={story}
					/>
				</div>
				{kind && (
					<span className="pointer-events-none absolute top-3 left-3 inline-flex h-6 items-center rounded-full bg-background/90 px-2.5 font-medium text-[11.5px] text-foreground shadow-sm backdrop-blur">
						{kind}
					</span>
				)}
			</div>
			<StoryMeta className="px-0.5 pt-3" story={story} />
			<Heading className="mt-1.5 line-clamp-2 px-0.5 font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em] group-hover/news:underline group-hover/news:underline-offset-2">
				<StoryLink story={story} />
			</Heading>
			{story.summary && (
				<p className="mt-1.5 line-clamp-2 px-0.5 text-[13.5px] text-foreground/55 leading-relaxed">
					{story.summary}
				</p>
			)}
			<NewsRowActions id={story._id} />
		</article>
	);
}

/**
 * The top story: the picture edge to edge beside a serif headline, no
 * panel. The top stories carousel shows several of these, one at a time.
 */
export function NewsLead({
	className,
	label = "Top story",
	priority = true,
	story,
}: {
	className?: string;
	label?: string;
	priority?: boolean;
	story: NewsStory;
}) {
	return (
		<article
			className={cn(
				"group/news relative mb-12 grid items-center gap-5 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10",
				className
			)}
		>
			<div className={cn(CARD_PICTURE, "md:rounded-3xl")}>
				<div className="size-full transition-transform duration-500 ease-out group-hover/news:scale-[1.03]">
					<StoryPicture
						priority={priority}
						sizes="(min-width: 768px) 55vw, 100vw"
						story={story}
					/>
				</div>
			</div>
			<div className="flex flex-col justify-center px-0.5" data-lead-text="">
				<p className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
					{label}
				</p>
				<h2 className="mt-3 font-display font-normal text-[30px] text-foreground leading-[1.05] tracking-[-0.01em] sm:text-[40px]">
					<StoryLink story={story} />
				</h2>
				{story.summary && (
					<p className="mt-4 line-clamp-4 text-[15px] text-foreground/65 leading-relaxed">
						{story.summary}
					</p>
				)}
				<StoryMeta className="mt-6" story={story} />
				<NewsRowActions id={story._id} />
			</div>
		</article>
	);
}
