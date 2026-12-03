import { cn } from "@updatenight/ui/lib/utils";
import {
	OutletLink,
	type StorySource,
} from "@/src/components/news/outlet-link";
import { formatNewsDate, withRef } from "@/src/lib/news";

export interface NewsItemData extends StorySource {
	_id: string;
	postedAt: string;
	summary: string;
	title: string;
}

/**
 * The one news item. The title links the story (new tab) and stretches over
 * the item; the source under it links its outlet's profile when it has one.
 * `card` for grids (home), `row` for lists (news page, dashboard).
 */
export function NewsItem({
	className,
	headingLevel: Heading = "h3",
	item,
	layout = "row",
}: {
	className?: string;
	headingLevel?: "h2" | "h3" | "h4";
	item: NewsItemData;
	layout?: "card" | "row";
}) {
	const date = formatNewsDate(item.postedAt);
	return (
		<article
			className={cn(
				"group/news relative flex flex-col gap-1.5 transition-colors",
				layout === "card"
					? "rounded-xl border border-border bg-card p-4 hover:bg-accent"
					: "rounded-lg px-3 py-3 hover:bg-accent",
				className
			)}
		>
			<Heading
				className={cn(
					"font-medium text-foreground text-sm leading-snug",
					layout === "card" && "line-clamp-2"
				)}
			>
				<a
					className="underline-offset-2 outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover/news:underline"
					href={withRef(item.sourceUrl)}
					rel="noopener noreferrer"
					target="_blank"
				>
					{item.title}
					<span className="sr-only"> (opens in a new tab)</span>
				</a>
			</Heading>
			{item.summary && (
				<p
					className={cn(
						"text-muted-foreground text-xs leading-relaxed",
						layout === "card" ? "line-clamp-2" : "line-clamp-3"
					)}
				>
					{item.summary}
				</p>
			)}
			<p className="mt-auto flex min-w-0 items-center gap-1.5 pt-0.5 text-muted-foreground text-xs">
				<OutletLink story={item} />
				{date && (
					<>
						<span aria-hidden="true">·</span>
						<time className="shrink-0 tabular-nums" dateTime={item.postedAt}>
							{date}
						</time>
					</>
				)}
			</p>
		</article>
	);
}
