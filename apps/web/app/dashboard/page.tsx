import type { Metadata } from "next";
import { getPayment } from "@/src/actions/get-payment";
import { DashboardClient } from "@/src/components/dashboard-client";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { getServerSession } from "@/src/lib/auth-server";

export const metadata: Metadata = {
	title: "Dashboard — Update Night",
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

// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
function mapEntry(e: any): DiscoveryEntry {
	return {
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
	};
}

// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
function mapNews(n: any): NewsItem {
	return {
		_id: n._id.toString(),
		title: n.title as string,
		summary: n.summary as string,
		sourceUrl: n.sourceUrl as string,
		sourceName: n.sourceName as string,
		postedAt: (n.postedAt as Date).toISOString(),
		topics: (n.topics ?? []) as string[],
	};
}

async function fetchDashboardData(userId: string): Promise<DashboardData> {
	const { connectMongo, Entry, View, News, Save } = await import(
		"@updatenight/db"
	);
	await connectMongo();

	const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

	const rawNewsQuery = await News.find({ status: "published" })
		.sort({ postedAt: -1 })
		.limit(6)
		.lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const rawNews = rawNewsQuery as any[];

	const rawSavesQuery = await Save.find({ userId })
		.populate("entryId")
		.sort({ createdAt: -1 })
		.limit(50)
		.lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const rawSaves = rawSavesQuery as any[];

	const categoryFreq: Record<string, number> = {};
	const savedEntryIds: string[] = [];
	const savedEntries: DiscoveryEntry[] = [];

	for (const save of rawSaves) {
		const entry = save.entryId;
		if (!entry?._id) {
			continue;
		}
		savedEntryIds.push(entry._id.toString());
		savedEntries.push(mapEntry(entry));
		for (const cat of entry.categories ?? []) {
			categoryFreq[cat as string] = (categoryFreq[cat as string] ?? 0) + 1;
		}
	}

	const topCategories = Object.entries(categoryFreq)
		.sort((a, b) => b[1] - a[1])
		.slice(0, 3)
		.map(([cat]) => cat);

	const recentViewQuery = await View.find({ userId })
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const recentViewDocs = recentViewQuery as any[];

	const viewedIds = [
		...new Set(
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
			recentViewDocs.map((v: any) => v.entryId?.toString()).filter(Boolean)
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
				.lean()
		),
	]);

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const recentlyViewed = (recentViewedRaw as any[]).map(mapEntry);

	const categoryRows: CategoryRow[] = topCategories
		.map((cat, i) => ({
			category: cat,
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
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
		// biome-ignore lint/suspicious/noExplicitAny: objectId from aggregation
		const trendingIds = trendingAgg.map((t: any) => t._id);
		const rawTrendingQuery = await Entry.find({
			_id: { $in: trendingIds },
			status: "published",
		}).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
		const rawTrending = rawTrendingQuery as any[];
		const idMap = new Map(rawTrending.map((e) => [e._id.toString(), e]));
		trending = trendingIds
			// biome-ignore lint/suspicious/noExplicitAny: objectId
			.map((id: any) => idMap.get(id.toString()))
			.filter(Boolean)
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
			.map((e: any) => mapEntry(e));
	} else {
		const rawTrendingQuery = await Entry.find({ status: "published" })
			.sort({ viewCount: -1 })
			.limit(16)
			.lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
		const rawTrending = rawTrendingQuery as any[];
		trending = rawTrending.map(mapEntry);
	}

	const rawNewQuery = await Entry.find({
		status: "published",
		publishedAt: { $gte: sevenDaysAgo },
	})
		.sort({ publishedAt: -1 })
		.limit(16)
		.lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown shape
	const rawNew = rawNewQuery as any[];

	return {
		news: rawNews.map(mapNews),
		savedEntries: savedEntries.slice(0, 16),
		recentlyViewed,
		categoryRows,
		trending,
		newThisWeek: rawNew.map(mapEntry),
		hasPersonalization: savedEntryIds.length > 0,
	};
}

export default async function DashboardPage() {
	const session = await getServerSession();
	// layout redirects if no session; this is a type-safety guard
	if (!session) {
		return null;
	}

	const [data, customerState] = await Promise.all([
		fetchDashboardData(session.user.id),
		getPayment(),
	]);

	const hasProSubscription =
		(customerState?.activeSubscriptions?.length ?? 0) > 0;

	return (
		<div className="container mx-auto max-w-5xl px-4">
			<DashboardClient
				data={data}
				hasProSubscription={hasProSubscription}
				session={session}
			/>
		</div>
	);
}
