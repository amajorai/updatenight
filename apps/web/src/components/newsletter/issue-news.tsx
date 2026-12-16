import type { IssueNewsPick } from "@updatenight/types/newsletter";
import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import { cn } from "@updatenight/ui/lib/utils";
import { MetaParts } from "@/src/components/meta-parts";
import { OutletPicture, outletName } from "@/src/components/news/outlet-link";
import { withRef } from "@/src/lib/news";
import { storyDateLabel } from "./issue-format";
import { IssueSection } from "./issue-section";
import { PickImage } from "./pick-image";

/** The tile the news cards show for a story without a picture: its source. */
function SourceTile({ story }: { story: IssueNewsPick }) {
	return (
		<div className="flex size-full flex-col items-center justify-center gap-3 bg-frame px-6 text-center">
			<OutletPicture
				className="size-12 rounded-[22%] bg-background ring-1 ring-black/5"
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

function NewsItem({
	number,
	priority,
	story,
}: {
	number: number;
	priority: boolean;
	story: IssueNewsPick;
}) {
	const day = storyDateLabel(story.postedAt);
	return (
		<li className="group/news relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 gap-y-4 border-border border-b py-8 first:pt-2 last:border-b-0 sm:grid-cols-[2.75rem_minmax(0,1fr)_15rem] sm:gap-x-6">
			<div
				className={cn(
					CARD_PICTURE,
					"col-span-2 sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:self-start"
				)}
			>
				<div className="relative size-full transition-transform duration-500 ease-out group-hover/news:scale-[1.03]">
					{story.image ? (
						<PickImage
							fallback={<SourceTile story={story} />}
							priority={priority}
							sizes="(min-width: 640px) 240px, 90vw"
							src={story.image}
						/>
					) : (
						<SourceTile story={story} />
					)}
				</div>
			</div>
			<span
				aria-hidden="true"
				className="font-display text-[30px] text-foreground/30 tabular-nums leading-none sm:row-start-1"
			>
				{number}
			</span>
			<div className="min-w-0 sm:row-start-1">
				<h3 className="font-display font-normal text-[23px] text-foreground leading-[1.12] tracking-[-0.01em] sm:text-[26px]">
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
				{story.blurb && (
					<p className="mt-2.5 text-[15px] text-foreground/65 leading-relaxed">
						{story.blurb}
					</p>
				)}
				<p className="mt-3 flex min-w-0 items-center gap-1.5 text-[12.5px] text-foreground/50">
					<MetaParts>
						<span className="flex min-w-0 items-center gap-1.5">
							<OutletPicture
								className="size-3.5 shrink-0 rounded-sm"
								size={14}
								story={story}
							/>
							<span className="truncate">{outletName(story)}</span>
						</span>
						{day && <span className="shrink-0">{day}</span>}
					</MetaParts>
				</p>
			</div>
		</li>
	);
}

/**
 * The news of an issue, numbered in the order the issue ranks them. A
 * headline opens the story at its outlet in a new tab, as the news cards of
 * the site do: the site has no page of its own per story.
 */
export function IssueNews({ news }: { news: IssueNewsPick[] }) {
	if (news.length === 0) {
		return null;
	}
	return (
		<IssueSection title="The news">
			<ol>
				{news.map((story, index) => (
					<NewsItem
						key={story.newsId}
						number={index + 1}
						priority={index === 0}
						story={story}
					/>
				))}
			</ol>
		</IssueSection>
	);
}
