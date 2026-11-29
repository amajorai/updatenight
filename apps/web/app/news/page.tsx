import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import type { Metadata } from "next";
import { ListingError } from "@/src/components/listing-error";
import { NewsItem } from "@/src/components/news-item";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "News",
	description:
		"AI developer news shared by the Update Night community, newest first.",
};

const SUBTITLE = "Everything shared so far, newest first.";

interface ApiNewsItem {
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
	items: ApiNewsItem[];
}

async function fetchNewsGroups(): Promise<NewsGroup[] | null> {
	try {
		const { items } = await serverFetch<{ items: ApiNewsItem[] }>(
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
						timeZone: "UTC",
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
							<h2 className="mb-2 px-3 font-medium text-muted-foreground text-xs uppercase tracking-wider">
								{group.dateLabel}
							</h2>
							<div className="flex flex-col gap-1">
								{group.items.map((item) => (
									<NewsItem item={item} key={item._id} />
								))}
							</div>
						</section>
					))}
				</div>
			)}
			<ListShare path="/news" title="AI and developer news" />
		</PageShell>
	);
}
