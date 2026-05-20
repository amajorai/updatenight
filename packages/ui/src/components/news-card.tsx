import type { NewsItem } from "@updatenight/types";
import { cn } from "../lib/utils";

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

interface NewsCardProps {
	className?: string;
	item: Pick<
		NewsItem,
		| "_id"
		| "title"
		| "summary"
		| "sourceUrl"
		| "sourceName"
		| "postedAt"
		| "topics"
	>;
}

export function NewsCard({ item, className }: NewsCardProps) {
	const date = new Date(item.postedAt).toLocaleDateString("en-SG", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
	return (
		<div className={cn("py-3", className)}>
			<a
				className="group block"
				href={appendRef(item.sourceUrl)}
				rel="noopener noreferrer"
				target="_blank"
			>
				<h3 className="mb-1 font-medium text-foreground text-sm leading-snug transition-colors group-hover:text-foreground/70">
					{item.title}
				</h3>
			</a>
			<p className="mb-2 text-foreground/60 text-xs leading-relaxed">
				{item.summary}
			</p>
			<div className="flex items-center gap-2 text-foreground/40 text-xs">
				<span>{item.sourceName}</span>
				<span>·</span>
				<time
					className="tabular-nums"
					dateTime={new Date(item.postedAt).toISOString()}
				>
					{date}
				</time>
			</div>
		</div>
	);
}
