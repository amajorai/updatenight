import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import type { Metadata } from "next";
import { ListingError } from "@/src/components/listing-error";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "News",
	description:
		"AI developer news shared by the Update Night community, newest first.",
};

const SUBTITLE = "Everything shared so far, newest first.";

interface NewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics: string[];
}

interface NewsGroup {
	dateLabel: string;
	isoDate: string;
	items: NewsItem[];
}

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

async function fetchNewsGroups(): Promise<NewsGroup[] | null> {
	try {
		const { items } = await serverFetch<{ items: NewsItem[] }>(
			"/api/news?limit=200&days=365"
		);

		const groups: Record<string, NewsGroup> = {};

		for (const item of items) {
			const d = new Date(item.postedAt);
			const iso = d.toISOString().slice(0, 10);
			if (!groups[iso]) {
				groups[iso] = {
					isoDate: iso,
					dateLabel: d.toLocaleDateString("en-SG", {
						weekday: "long",
						month: "long",
						day: "numeric",
					}),
					items: [],
				};
			}
			groups[iso].items.push({
				_id: item._id,
				title: item.title,
				summary: item.summary,
				sourceUrl: item.sourceUrl,
				sourceName: item.sourceName,
				postedAt: item.postedAt,
				topics: item.topics ?? [],
			});
		}

		return Object.values(groups);
	} catch {
		// null, not [], so a failed call never looks like "no news yet".
		return null;
	}
}

export default async function NewsPage() {
	const groups = await fetchNewsGroups();
	if (!groups) {
		return <ListingError subtitle={SUBTITLE} title="News" width="narrow" />;
	}

	return (
		<PageShell width="narrow">
			<PageHeader className="mb-8" subtitle={SUBTITLE} title="News" />

			{groups.length === 0 ? (
				<EmptyState
					description="News shared by the community shows up here, newest first."
					icon={<Newspaper aria-hidden="true" className="size-5" />}
					title="No news yet"
				/>
			) : (
				<div className="space-y-10">
					{groups.map((group) => (
						<section key={group.isoDate}>
							<h2 className="mb-4 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								{group.dateLabel}
							</h2>
							<div className="space-y-0">
								{group.items.map((item, i) => (
									<div
										className={`py-4 ${i < group.items.length - 1 ? "border-border border-b" : ""}`}
										key={item._id}
									>
										<a
											className="group mb-1 block"
											href={appendRef(item.sourceUrl)}
											rel="noopener noreferrer"
											target="_blank"
										>
											<h3 className="font-medium text-foreground text-sm leading-snug transition-colors group-hover:text-foreground/70">
												{item.title}
											</h3>
										</a>
										<p className="mb-2 text-foreground/60 text-xs leading-relaxed">
											{item.summary}
										</p>
										<div className="flex items-center gap-2 text-foreground/35 text-xs">
											<span>{item.sourceName}</span>
											<span>·</span>
											<time className="tabular-nums" dateTime={item.postedAt}>
												{new Date(item.postedAt).toLocaleDateString("en-SG", {
													month: "short",
													day: "numeric",
												})}
											</time>
										</div>
									</div>
								))}
							</div>
						</section>
					))}
				</div>
			)}
		</PageShell>
	);
}
