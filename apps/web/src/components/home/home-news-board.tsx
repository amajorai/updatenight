import Link from "next/link";
import type { NewsItemData } from "@/src/components/news-item";
import { formatNewsDate, sourceIconUrl, withRef } from "@/src/lib/news";

/** Numbered news list in ruled columns, read top to bottom. */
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
				{news.map((item, i) => {
					const icon = sourceIconUrl(item.sourceUrl);
					return (
						<li className="bg-background" key={item._id}>
							<a
								className="group/news flex h-full items-start gap-4 px-5 py-4 transition-colors hover:bg-frame"
								href={withRef(item.sourceUrl)}
								rel="noopener"
								target="_blank"
							>
								<span className="w-6 shrink-0 pt-0.5 text-[13px] text-foreground/35 tabular-nums">
									{String(i + 1).padStart(2, "0")}
								</span>
								<span className="min-w-0 flex-1">
									<span className="line-clamp-2 text-[14.5px] text-foreground leading-snug group-hover/news:underline group-hover/news:underline-offset-2">
										{item.title}
									</span>
									<span className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-foreground/45">
										{icon && (
											// biome-ignore lint/performance/noImgElement: 14px site icon
											<img
												alt=""
												className="size-3.5 rounded-sm"
												height={14}
												loading="lazy"
												src={icon}
												width={14}
											/>
										)}
										<span className="truncate">{item.sourceName}</span>
										<span aria-hidden="true">·</span>
										<time className="shrink-0" dateTime={item.postedAt}>
											{formatNewsDate(item.postedAt)}
										</time>
									</span>
								</span>
							</a>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
