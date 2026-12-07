"use client";

import type { NewsOutlet } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { DiscoveryRow } from "@/src/components/discovery";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { HomeNewsBoard } from "@/src/components/home/home-news-board";
import { PageHeader } from "@/src/components/page-header";
import { authClient } from "@/src/lib/auth-client";

interface NewsItem {
	_id: string;
	outlet?: NewsOutlet;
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
		<>
			<PageHeader
				actions={
					hasProSubscription ? (
						<Button
							onClick={async () => {
								await authClient.customer.portal();
							}}
							size="sm"
							type="button"
							variant="outline"
						>
							Manage subscription
						</Button>
					) : (
						<Button
							onClick={async () => {
								await authClient.checkout({ slug: "pro" });
							}}
							size="sm"
							type="button"
						>
							Upgrade to Pro
						</Button>
					)
				}
				className="mb-12"
				eyebrow={hasProSubscription ? "Pro plan" : "Free plan"}
				title={session.user.name || "Your dashboard"}
			/>

			<div>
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
					<div className="mb-16 rounded-3xl bg-frame px-6 py-12 text-center sm:py-16">
						<p className="font-medium text-[26px] text-foreground leading-none tracking-[-0.035em] sm:text-[32px]">
							Your feed will personalize as you explore
						</p>
						<p className="mx-auto mt-4 max-w-md text-[15px] text-foreground/55 leading-relaxed">
							Save tools, skills, and MCP servers to see recommendations based
							on your interests.
						</p>
						<Link className={`${PRIMARY_ACTION} mt-7`} href="/directory">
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
						href="/directory"
						items={newThisWeek}
						title="New This Week"
					/>
				)}

				<HomeNewsBoard news={news} />
			</div>
		</>
	);
}
