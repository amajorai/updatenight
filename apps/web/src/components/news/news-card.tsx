import type { NewsCompiled, NewsMedia } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import {
	NEWS_TYPES,
	type NewsType,
	TypeBadge,
} from "@updatenight/ui/components/type-badge";
import { cn } from "@updatenight/ui/lib/utils";
import { MetaParts } from "@/src/components/meta-parts";
import { PickImage } from "@/src/components/newsletter/pick-image";
import { curatedOrigin, OriginMark } from "@/src/components/origin-mark";
import { TimeAgo } from "@/src/components/time-ago";
import { storyMedia } from "@/src/lib/media";
import { CompiledMark } from "./compiled-article";
import { NewsRowActions } from "./news-row-actions";
import {
	OutletLink,
	OutletPicture,
	outletName,
	type StorySource,
} from "./outlet-link";
import { StoryMotion } from "./story-motion";
import { StoryTitleLink } from "./story-title-link";

export interface NewsStory extends StorySource {
	_id: string;
	category?: string;
	/** Set when AI compiled an article of our own; a list has only its sources. */
	compiled?: NewsCompiled;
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
			<span className="line-clamp-2 font-display text-2xl text-frame-ink/80 leading-tight">
				{outletName(story)}
			</span>
		</div>
	);
}

/** The picture of the story, or its source tile when it has none or it fails. */
function StoryPicture({
	priority,
	shown = true,
	sizes,
	story,
}: {
	priority?: boolean;
	/** False while another story covers this one: its video then waits. */
	shown?: boolean;
	sizes: string;
	story: NewsStory;
}) {
	// The story's first picture or video; the feed shows all of them.
	const first = storyMedia(story)[0];
	if (first && first.kind !== "image") {
		return <StoryMotion photo={first} shown={shown} />;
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
				"flex min-w-0 items-center gap-1.5 text-[12.5px] text-foreground/60",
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

/**
 * Says that AI compiled the story's article. A line of its own: beside the
 * outlet and the time a narrow card would cut the words short.
 */
function StoryMark({
	className,
	story,
}: {
	className?: string;
	story: NewsStory;
}) {
	if (!story.compiled) {
		return null;
	}
	return (
		<p className={cn("flex text-[12.5px] text-foreground/60", className)}>
			<CompiledMark compiled={story.compiled} />
		</p>
	);
}

/** Whether a category has a badge; "other" and unknown ones have none. */
function isNewsType(category: string): category is NewsType {
	return NEWS_TYPES.some((type) => type === category);
}

/**
 * A news story in the grid: the picture edge to edge, then the text. The
 * title is an h2 on the news page and an h3 under a section heading.
 * `priority` is for a card in the first view of a page: its picture then
 * loads at once.
 */
export function NewsCard({
	headingLevel: Heading = "h2",
	priority,
	showCategory = true,
	story,
}: {
	headingLevel?: StoryHeading;
	priority?: boolean;
	/** False on a list of one category, where every card would say the same. */
	showCategory?: boolean;
	story: NewsStory;
}) {
	const kind =
		showCategory && story.category && isNewsType(story.category)
			? story.category
			: undefined;
	return (
		<article className="group/news relative flex flex-col" data-key-row="">
			<div className={CARD_PICTURE}>
				<div className="size-full transition-transform duration-500 ease-out group-hover/news:scale-[1.03]">
					<StoryPicture
						priority={priority}
						sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
						story={story}
					/>
				</div>
				{kind && (
					<TypeBadge
						className="pointer-events-none absolute top-3 left-3"
						size="picture"
						type={kind}
					/>
				)}
			</div>
			<StoryMeta className="px-0.5 pt-3" story={story} />
			<Heading className="mt-1.5 line-clamp-2 break-words px-0.5 font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em] group-hover/news:underline group-hover/news:underline-offset-2">
				<StoryTitleLink story={story}>{story.title}</StoryTitleLink>
			</Heading>
			{story.summary && (
				<p className="mt-1.5 line-clamp-2 break-words px-0.5 text-[13.5px] text-foreground/60 leading-relaxed">
					{story.summary}
				</p>
			)}
			<StoryMark className="mt-2 px-0.5" story={story} />
			<NewsRowActions story={story} />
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
	shown,
	story,
}: {
	className?: string;
	label?: string;
	priority?: boolean;
	/** False for a top story that is not the one on show. */
	shown?: boolean;
	story: NewsStory;
}) {
	return (
		<article
			className={cn(
				"group/news relative mb-12 grid items-center gap-5 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10",
				className
			)}
			data-key-row=""
		>
			<div className={cn(CARD_PICTURE, "md:rounded-3xl")}>
				<div className="size-full transition-transform duration-500 ease-out group-hover/news:scale-[1.03]">
					<StoryPicture
						priority={priority}
						shown={shown}
						sizes="(min-width: 768px) 55vw, 100vw"
						story={story}
					/>
				</div>
			</div>
			<div
				className="flex min-w-0 flex-col justify-center px-0.5"
				data-lead-text=""
			>
				<p className="text-[12.5px] text-foreground/60 uppercase tracking-[0.12em]">
					{label}
				</p>
				<h2 className="mt-3 break-words font-display font-normal text-[30px] text-foreground leading-[1.05] tracking-[-0.01em] sm:text-[40px]">
					<StoryTitleLink story={story}>{story.title}</StoryTitleLink>
				</h2>
				{story.summary && (
					<p className="mt-4 line-clamp-4 break-words text-[15px] text-foreground/65 leading-relaxed">
						{story.summary}
					</p>
				)}
				<StoryMeta className="mt-6" story={story} />
				<StoryMark className="mt-1.5" story={story} />
				<NewsRowActions story={story} />
			</div>
		</article>
	);
}
