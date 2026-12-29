import type { ArticleCard as Card } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { articlePath, readingTime } from "@/src/lib/articles";
import { ArticleCover } from "./article-image";

/**
 * An article where posts are listed: its cover, title and first words. The
 * whole card is one link to the article.
 */
export function ArticleCard({
	article,
	className,
	id,
}: {
	article: Card;
	className?: string;
	id: string;
}) {
	return (
		<Link
			className={cn(
				"block overflow-hidden rounded-2xl border border-border outline-none transition-colors hover:bg-frame/60 focus-visible:ring-2 focus-visible:ring-ring",
				className
			)}
			data-article-card=""
			href={articlePath(id)}
		>
			{article.cover && (
				<ArticleCover
					sizes="(min-width: 768px) 640px, 100vw"
					src={article.cover}
				/>
			)}
			<div className="px-4 py-3.5">
				<p className="line-clamp-3 break-words font-semibold text-[17px] text-foreground leading-snug">
					{article.title}
				</p>
				{article.excerpt && (
					<p className="mt-1 line-clamp-3 break-words text-[14.5px] text-foreground/60 leading-relaxed">
						{article.excerpt}
					</p>
				)}
				<p className="mt-2 text-[12.5px] text-foreground/45">
					Article · {readingTime(article.readingMinutes)}
				</p>
			</div>
		</Link>
	);
}
