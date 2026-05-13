import type { NewsItem } from "@updatenight/types";
import { cn } from "../lib/utils";
import { NewsCard } from "./news-card";

interface GroupedNews {
	dateLabel: string;
	isoDate: string;
	items: Pick<
		NewsItem,
		| "_id"
		| "title"
		| "summary"
		| "sourceUrl"
		| "sourceName"
		| "postedAt"
		| "topics"
	>[];
}

interface NewsTimelineProps {
	className?: string;
	groups: GroupedNews[];
}

export function NewsTimeline({ groups, className }: NewsTimelineProps) {
	return (
		<div className={cn("space-y-8", className)}>
			{groups.map((group) => (
				<section key={group.isoDate}>
					<h2 className="mb-3 font-medium text-foreground/40 text-xs uppercase tracking-wider">
						{group.dateLabel}
					</h2>
					<div className="divide-y divide-border">
						{group.items.map((item) => (
							<NewsCard item={item} key={item._id} />
						))}
					</div>
				</section>
			))}
		</div>
	);
}
