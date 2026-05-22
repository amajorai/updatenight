"use client";

import { NewsCard } from "@updatenight/ui/components/news-card";
import Link from "next/link";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { DiscoveryRow } from "@/src/components/discovery";
import { PreviewProvider } from "@/src/components/entry-preview-dialog";
import { authClient } from "@/src/lib/auth-client";

interface NewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics: string[];
}

interface CategoryRow {
	category: string;
	items: DiscoveryEntry[];
}

interface DashboardData {
	categoryRows: CategoryRow[];
	hasPersonalization: boolean;
	news: NewsItem[];
	newThisWeek: DiscoveryEntry[];
	recentlyViewed: DiscoveryEntry[];
	savedEntries: DiscoveryEntry[];
	trending: DiscoveryEntry[];
}

interface Session {
	user: {
		id: string;
		email: string;
		name?: string;
		image?: string | null;
	};
}

export function DashboardClient({
	data,
	hasProSubscription,
	session,
}: {
	data: DashboardData;
	hasProSubscription: boolean;
	session: Session;
}) {
	const {
		news,
		savedEntries,
		recentlyViewed,
		categoryRows,
		trending,
		newThisWeek,
		hasPersonalization,
	} = data;

	return (
		<PreviewProvider>
			<div className="flex items-center justify-between border-foreground/[0.06] border-b py-4">
				<div>
					<p className="font-medium text-foreground text-sm">
						{session.user.name}
					</p>
					<p className="text-foreground/40 text-xs">
						{hasProSubscription ? "Pro plan" : "Free plan"}
					</p>
				</div>
				{hasProSubscription ? (
					<button
						className="rounded-md border border-border px-3 py-1.5 text-sm"
						onClick={async () => {
							await authClient.customer.portal();
						}}
						type="button"
					>
						Manage subscription
					</button>
				) : (
					<button
						className="rounded-md bg-foreground px-3 py-1.5 text-background text-sm"
						onClick={async () => {
							await authClient.checkout({ slug: "pro" });
						}}
						type="button"
					>
						Upgrade to Pro
					</button>
				)}
			</div>

			<div className="py-8">
				{hasPersonalization ? (
					<>
						{categoryRows.map((row) => (
							<DiscoveryRow
								badge="For You"
								badgeVariant="brand"
								items={row.items}
								key={row.category}
								title={`Because you're into ${row.category}`}
							/>
						))}

						{savedEntries.length > 0 && (
							<DiscoveryRow
								badge="Saved"
								badgeVariant="new"
								href="/library"
								items={savedEntries}
								title="Recently saved"
							/>
						)}

						{recentlyViewed.length > 0 && (
							<DiscoveryRow items={recentlyViewed} title="Continue exploring" />
						)}
					</>
				) : (
					<div className="mb-10 rounded-xl border border-foreground/[0.06] bg-foreground/[0.02] p-8 text-center">
						<p className="mb-1 font-medium text-foreground text-sm">
							Your feed will personalize as you explore
						</p>
						<p className="mb-4 text-foreground/40 text-xs">
							Save tools, skills, and MCP servers to see recommendations based
							on your interests.
						</p>
						<Link
							className="text-primary text-xs hover:underline"
							href="/tools"
						>
							Browse the catalog
						</Link>
					</div>
				)}

				{trending.length > 0 && (
					<DiscoveryRow
						badge="Trending"
						badgeVariant="brand"
						items={trending}
						title="Trending This Week"
					/>
				)}

				{newThisWeek.length > 0 && (
					<DiscoveryRow
						badge="New"
						badgeVariant="new"
						href="/tools"
						items={newThisWeek}
						title="New This Week"
					/>
				)}

				{news.length > 0 && (
					<section>
						<div className="mb-4 flex items-center justify-between">
							<h2 className="font-semibold text-base text-foreground">
								Latest news
							</h2>
							<Link
								className="text-foreground/40 text-xs transition-colors hover:text-foreground"
								href="/news"
							>
								See all
							</Link>
						</div>
						<div className="divide-y divide-foreground/[0.06]">
							{news.map((item) => (
								<NewsCard
									item={{ ...item, postedAt: new Date(item.postedAt) }}
									key={item._id}
								/>
							))}
						</div>
					</section>
				)}
			</div>
		</PreviewProvider>
	);
}
