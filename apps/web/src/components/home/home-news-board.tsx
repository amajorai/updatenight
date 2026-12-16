import Link from "next/link";
import { MetaParts } from "@/src/components/meta-parts";
import { OutletLink } from "@/src/components/news/outlet-link";
import type { NewsItemData } from "@/src/components/news-item";
import { TimeAgo } from "@/src/components/time-ago";
import { withRef } from "@/src/lib/news";

/**
 * Numbered news list in ruled columns, read top to bottom. The headline
 * link stretches over its cell; the source links its outlet above it.
 */
export function HomeNewsBoard({ news }: { news: NewsItemData[] }) {
	if (news.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="home-news" className="mb-16">
			<div className="mb-4 flex items-baseline justify-between">
				<h2
					className="font-medium text-[15px] text-foreground tracking-[-0.01em]"
					id="home-news"
				>
					Tonight's news
				</h2>
				<Link
					className="text-[13.5px] text-foreground/50 transition-colors hover:text-foreground"
					href="/news"
				>
					All news
				</Link>
			</div>
			<ol className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
				{news.map((item, i) => (
					<li
						className="group/news relative flex h-full items-start gap-4 bg-background px-5 py-4 transition-colors hover:bg-frame"
						key={item._id}
					>
						<span className="w-6 shrink-0 pt-0.5 text-[13px] text-foreground/35 tabular-nums">
							{String(i + 1).padStart(2, "0")}
						</span>
						<span className="min-w-0 flex-1">
							<a
								className="line-clamp-2 text-[14.5px] text-foreground leading-snug outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset group-hover/news:underline group-hover/news:underline-offset-2"
								href={withRef(item.sourceUrl)}
								rel="noopener"
								target="_blank"
							>
								{item.title}
								<span className="sr-only"> (opens in a new tab)</span>
							</a>
							<span className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-foreground/45">
								<MetaParts>
									<OutletLink
										className="gap-1.5"
										icon={{ className: "size-3.5 rounded-sm", size: 14 }}
										story={item}
									/>
									<TimeAgo value={item.postedAt} />
								</MetaParts>
							</span>
						</span>
					</li>
				))}
			</ol>
		</section>
	);
}
