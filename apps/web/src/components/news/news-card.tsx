import { cn } from "@updatenight/ui/lib/utils";
import Image from "next/image";
import {
	formatNewsDate,
	NEWS_CATEGORY_LABELS,
	sourceIconUrl,
	withRef,
} from "@/src/lib/news";

export interface NewsStory {
	_id: string;
	category?: string;
	image?: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
}

const PICTURE =
	"relative w-full overflow-hidden rounded-[10px] bg-background shadow-[0_1px_2px_rgb(0_0_0/0.06),0_14px_32px_-14px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.05] dark:ring-white/[0.07]";

/** The picture of the story, or a tile with the icon and name of its source. */
function StoryPicture({
	priority,
	sizes,
	story,
}: {
	priority?: boolean;
	sizes: string;
	story: NewsStory;
}) {
	if (story.image) {
		return (
			<Image
				alt=""
				className="object-cover"
				fill
				priority={priority}
				sizes={sizes}
				src={story.image}
			/>
		);
	}
	const icon = sourceIconUrl(story.sourceUrl, 128);
	return (
		<div className="flex size-full flex-col items-center justify-center gap-3 bg-frame px-6 text-center">
			{icon && (
				// biome-ignore lint/performance/noImgElement: small site icon from another host
				<img
					alt=""
					className="size-12 rounded-[22%] bg-background object-cover ring-1 ring-black/5"
					height={48}
					loading="lazy"
					src={icon}
					width={48}
				/>
			)}
			<span className="line-clamp-2 font-display text-2xl text-frame-ink/80 leading-none">
				{story.sourceName}
			</span>
		</div>
	);
}

function StoryMeta({
	className,
	story,
}: {
	className?: string;
	story: NewsStory;
}) {
	const icon = sourceIconUrl(story.sourceUrl);
	const date = formatNewsDate(story.postedAt);
	return (
		<p
			className={cn(
				"flex min-w-0 items-center gap-1.5 text-[12.5px] text-foreground/50",
				className
			)}
		>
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
	);
}

/** The title is the only link and stretches over the whole story. */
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

/** A news story in the grid: the picture in a soft frame, then the text. */
export function NewsCard({ story }: { story: NewsStory }) {
	const kind =
		story.category && story.category !== "other"
			? NEWS_CATEGORY_LABELS[story.category]
			: undefined;
	return (
		<article className="group/news relative flex flex-col">
			<div className="relative flex aspect-[16/11] items-center overflow-hidden rounded-2xl bg-frame px-3.5 transition-colors duration-300 group-hover/news:bg-frame-hover sm:px-5">
				<div
					className={cn(
						PICTURE,
						"aspect-[40/21] transition-transform duration-500 ease-out group-hover/news:-translate-y-1"
					)}
				>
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
			<h2 className="mt-1.5 line-clamp-2 px-0.5 font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em] group-hover/news:underline group-hover/news:underline-offset-2">
				<StoryLink story={story} />
			</h2>
			{story.summary && (
				<p className="mt-1.5 line-clamp-2 px-0.5 text-[13.5px] text-foreground/55 leading-relaxed">
					{story.summary}
				</p>
			)}
		</article>
	);
}

/** The top story: one wide panel, the picture beside a serif headline. */
export function NewsLead({ story }: { story: NewsStory }) {
	return (
		<article className="group/news relative mb-10 grid overflow-hidden rounded-3xl bg-frame transition-colors duration-300 hover:bg-frame-hover md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
			<div className="p-4 sm:p-7 md:pr-0">
				<div className={cn(PICTURE, "aspect-[40/21]")}>
					<StoryPicture
						priority
						sizes="(min-width: 768px) 55vw, 100vw"
						story={story}
					/>
				</div>
			</div>
			<div className="flex flex-col justify-center px-5 pb-7 sm:px-9 md:py-9">
				<p className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
					Top story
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
			</div>
		</article>
	);
}
