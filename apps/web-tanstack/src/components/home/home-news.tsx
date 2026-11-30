import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

export type NewsItem = {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
};

export function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

export function NewsSection({ news }: { news: NewsItem[] }) {
	if (!news.length) return null;
	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-semibold text-base text-foreground">Recent News</h2>
				<Link
					className="flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
					to="/news"
				>
					All news <ChevronRight className="h-3 w-3" />
				</Link>
			</div>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{news.map((item) => (
					<a
						className="group rounded-lg border border-border/50 bg-foreground/3 p-4 transition-colors hover:border-foreground/20 hover:bg-foreground/6"
						href={appendRef(item.sourceUrl)}
						key={item._id}
						rel="noopener noreferrer"
						target="_blank"
					>
						<h3 className="mb-1.5 line-clamp-2 font-medium text-sm text-foreground leading-snug transition-colors group-hover:text-foreground/70">
							{item.title}
						</h3>
						<p className="mb-3 line-clamp-2 text-foreground/55 text-xs leading-relaxed">
							{item.summary}
						</p>
						<div className="flex items-center gap-2 text-foreground/35 text-xs">
							<span>{item.sourceName}</span>
							<span>·</span>
							<time dateTime={item.postedAt}>
								{new Date(item.postedAt).toLocaleDateString("en-SG", {
									month: "short",
									day: "numeric",
								})}
							</time>
						</div>
					</a>
				))}
			</div>
		</section>
	);
}
