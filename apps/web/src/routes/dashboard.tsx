import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Button } from "@updatenight/ui/components/button";
import { NewsCard } from "@updatenight/ui/components/news-card";

import type { DiscoveryEntry } from "@/components/discovery";
import { DiscoveryRow } from "@/components/discovery";
import { getPayment } from "@/functions/get-payment";
import { getUser } from "@/functions/get-user";
import { authClient } from "@/lib/auth-client";
import { authMiddleware } from "@/middleware/auth";

type NewsItem = {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string[];
};

type CategoryRow = {
	category: string;
	items: DiscoveryEntry[];
};

type DashboardData = {
	news: NewsItem[];
	savedEntries: DiscoveryEntry[];
	recentlyViewed: DiscoveryEntry[];
	categoryRows: CategoryRow[];
	trending: DiscoveryEntry[];
	newThisWeek: DiscoveryEntry[];
	hasPersonalization: boolean;
};

const fetchDashboardData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }): Promise<DashboardData> => {
		const userId = context.session?.user.id;
		const { connectMongo, Entry, View, News, Save } = await import("@updatenight/db");
		await connectMongo();

		const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const mapEntry = (e: any): DiscoveryEntry => ({
			_id: e._id.toString(),
			kind: e.kind,
			slug: e.slug,
			name: e.name,
			tagline: e.tagline,
			pricing: e.pricing,
			categories: e.categories ?? [],
			ogImage: e.ogImage,
			sponsored: e.sponsored ?? false,
			featured: e.featured ?? false,
		});

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const mapNews = (n: any): NewsItem => ({
			_id: n._id.toString(),
			title: n.title as string,
			summary: n.summary as string,
			sourceUrl: n.sourceUrl as string,
			sourceName: n.sourceName as string,
			postedAt: (n.postedAt as Date).toISOString(),
			topics: (n.topics ?? []) as string[],
		});

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawNews = await News.find({ status: "published" })
			.sort({ postedAt: -1 })
			.limit(6)
			.lean() as any[];

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawSaves = userId
			? await Save.find({ userId })
					.populate("entryId")
					.sort({ createdAt: -1 })
					.limit(50)
					.lean() as any[]
			: [];

		const categoryFreq: Record<string, number> = {};
		const savedEntryIds: string[] = [];
		const savedEntries: DiscoveryEntry[] = [];

		for (const save of rawSaves) {
			const entry = save.entryId;
			if (!entry?._id) continue;
			savedEntryIds.push(entry._id.toString());
			savedEntries.push(mapEntry(entry));
			for (const cat of (entry.categories ?? [])) {
				categoryFreq[cat as string] = (categoryFreq[cat as string] ?? 0) + 1;
			}
		}

		const topCategories = Object.entries(categoryFreq)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 3)
			.map(([cat]) => cat);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const recentViewDocs = userId
			? await View.find({ userId }).sort({ createdAt: -1 }).limit(100).lean() as any[]
			: [];

		const viewedIds = [
			...new Set(
				recentViewDocs
					// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
					.map((v: any) => v.entryId?.toString())
					.filter(Boolean),
			),
		]
			.filter((id) => !savedEntryIds.includes(id as string))
			.slice(0, 16) as string[];

		const [recentViewedRaw, ...catItemsRaw] = await Promise.all([
			viewedIds.length > 0
				? Entry.find({ _id: { $in: viewedIds }, status: "published" }).lean()
				: Promise.resolve([]),
			...topCategories.map((cat) =>
				Entry.find({
					status: "published",
					categories: cat,
					_id: { $nin: savedEntryIds },
				})
					.sort({ publishedAt: -1 })
					.limit(16)
					.lean(),
			),
		]);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const recentlyViewed = (recentViewedRaw as any[]).map(mapEntry);

		const categoryRows: CategoryRow[] = topCategories
			.map((cat, i) => ({
				category: cat,
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				items: (catItemsRaw[i] as any[]).map(mapEntry),
			}))
			.filter((row) => row.items.length > 0);

		const trendingAgg = await View.aggregate([
			{ $match: { createdAt: { $gte: sevenDaysAgo } } },
			{ $group: { _id: "$entryId", count: { $sum: 1 } } },
			{ $sort: { count: -1 } },
			{ $limit: 16 },
		]);

		let trending: DiscoveryEntry[] = [];
		if (trendingAgg.length > 0) {
			// biome-ignore lint/suspicious/noExplicitAny: objectId
			const trendingIds = trendingAgg.map((t: any) => t._id);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const rawTrending = await Entry.find({
				_id: { $in: trendingIds },
				status: "published",
			}).lean() as any[];
			const idMap = new Map(rawTrending.map((e) => [e._id.toString(), e]));
			trending = trendingIds
				// biome-ignore lint/suspicious/noExplicitAny: objectId
				.map((id: any) => idMap.get(id.toString()))
				.filter(Boolean)
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				.map((e: any) => mapEntry(e));
		} else {
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const rawTrending = await Entry.find({ status: "published" })
				.sort({ viewCount: -1 })
				.limit(16)
				.lean() as any[];
			trending = rawTrending.map(mapEntry);
		}

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawNew = await Entry.find({
			status: "published",
			publishedAt: { $gte: sevenDaysAgo },
		})
			.sort({ publishedAt: -1 })
			.limit(16)
			.lean() as any[];

		return {
			news: rawNews.map(mapNews),
			savedEntries: savedEntries.slice(0, 16),
			recentlyViewed,
			categoryRows,
			trending,
			newThisWeek: rawNew.map(mapEntry),
			hasPersonalization: savedEntryIds.length > 0,
		};
	});

export const Route = createFileRoute("/dashboard")({
	component: RouteComponent,
	beforeLoad: async () => {
		const session = await getUser();
		const customerState = await getPayment();
		return { session, customerState };
	},
	loader: async ({ context }) => {
		if (!context.session) {
			throw redirect({ to: "/login" });
		}
		return fetchDashboardData();
	},
});

function RouteComponent() {
	const { session, customerState } = Route.useRouteContext();
	const {
		news,
		savedEntries,
		recentlyViewed,
		categoryRows,
		trending,
		newThisWeek,
		hasPersonalization,
	} = Route.useLoaderData();

	const hasProSubscription =
		(customerState?.activeSubscriptions?.length ?? 0) > 0;

	return (
		<div className="container mx-auto max-w-5xl px-4">
			<div className="flex items-center justify-between border-b border-foreground/[0.06] py-4">
				<div>
					<p className="text-sm font-medium text-foreground">
						{session?.user.name}
					</p>
					<p className="text-xs text-foreground/40">
						{hasProSubscription ? "Pro plan" : "Free plan"}
					</p>
				</div>
				{hasProSubscription ? (
					<Button
						size="sm"
						variant="outline"
						onClick={async function handlePortal() {
							await authClient.customer.portal();
						}}
					>
						Manage subscription
					</Button>
				) : (
					<Button
						size="sm"
						onClick={async function handleUpgrade() {
							await authClient.checkout({ slug: "pro" });
						}}
					>
						Upgrade to Pro
					</Button>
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
							<DiscoveryRow
								items={recentlyViewed}
								title="Continue exploring"
							/>
						)}
					</>
				) : (
					<div className="mb-10 rounded-xl border border-foreground/[0.06] bg-foreground/[0.02] p-8 text-center">
						<p className="mb-1 font-medium text-sm text-foreground">
							Your feed will personalize as you explore
						</p>
						<p className="mb-4 text-foreground/40 text-xs">
							Save tools, skills, and MCP servers to see recommendations based on your interests.
						</p>
						<Link
							className="text-[#F5C518] text-xs hover:underline"
							to="/tools"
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
								className="text-xs text-foreground/40 transition-colors hover:text-foreground"
								to="/news"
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
		</div>
	);
}
