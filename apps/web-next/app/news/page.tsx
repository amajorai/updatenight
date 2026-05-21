import type { Metadata } from "next";
import { PageHeader } from "@/src/components/page-header";

export const metadata: Metadata = {
	title: "News Archive — Update Night",
	description: "Everything shared so far — a full archive of AI dev news.",
};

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

async function fetchNewsGroups(): Promise<NewsGroup[]> {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const rawItems = (await News.find({ status: "published" })
			.sort({ postedAt: -1 })
			.limit(500)
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			.lean()) as any[];

		const groups: Record<string, NewsGroup> = {};

		for (const item of rawItems) {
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
				_id: item._id.toString(),
				title: item.title,
				summary: item.summary,
				sourceUrl: item.sourceUrl,
				sourceName: item.sourceName,
				postedAt: item.postedAt.toISOString(),
				topics: item.topics,
			});
		}

		return Object.values(groups);
	} catch {
		return [];
	}
}

export default async function NewsPage() {
	const groups = await fetchNewsGroups();

	return (
		<div className="container mx-auto max-w-2xl px-4 py-8">
			<PageHeader
				className="mb-8"
				subtitle="Everything shared so far, in reverse chronological order."
				title="News Archive"
			/>

			{groups.length === 0 ? (
				<div className="py-16 text-center text-foreground/40 text-sm">
					No news yet. Check back soon.
				</div>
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
		</div>
	);
}
