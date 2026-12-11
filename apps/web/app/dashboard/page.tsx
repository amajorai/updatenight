import type { NewsOutlet } from "@updatenight/types";
import type { Metadata } from "next";
import { getPayment } from "@/src/actions/get-payment";
import { DashboardClient } from "@/src/components/dashboard-client";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import {
	type EntryMaker,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Dashboard",
};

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

interface ApiEntry {
	_id: string;
	brand?: EntryMaker | null;
	categories: string[];
	featured: boolean;
	kind: "tool" | "skill" | "mcp";
	name: string;
	ogImage?: string;
	pricing: DiscoveryEntry["pricing"];
	publishedAt?: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiNewsItem {
	_id: string;
	outlet?: NewsOutlet;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics?: string[];
}

function mapEntry(e: ApiEntry): DiscoveryEntry {
	return {
		_id: e._id,
		kind: e.kind,
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories ?? [],
		ogImage: e.ogImage,
		logo: entryOwnLogo(e),
		github: entryGithub(e),
		sponsored: e.sponsored ?? false,
		featured: e.featured ?? false,
		brand: entryMaker(e),
	};
}

async function fetchDashboardData(): Promise<DashboardData> {
	try {
		const [newsRes, entriesRes] = await Promise.all([
			serverFetch<{ items: ApiNewsItem[] }>("/api/news?limit=6&days=30"),
			serverFetch<{ items: ApiEntry[] }>("/api/entries?kind=tool&limit=16"),
		]);

		const news: NewsItem[] = newsRes.items.map((n) => ({
			_id: n._id,
			title: n.title,
			summary: n.summary,
			sourceUrl: n.sourceUrl,
			sourceName: n.sourceName,
			outlet: n.outlet,
			postedAt: n.postedAt,
			topics: n.topics ?? [],
		}));

		const trending = entriesRes.items.map(mapEntry);

		const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
		const newThisWeek = entriesRes.items
			.filter((e) => {
				if (!e.publishedAt) {
					return false;
				}
				return new Date(e.publishedAt).getTime() >= sevenDaysAgo;
			})
			.slice(0, 16)
			.map(mapEntry);

		return {
			news,
			savedEntries: [],
			recentlyViewed: [],
			categoryRows: [],
			trending,
			newThisWeek,
			hasPersonalization: false,
		};
	} catch {
		return {
			news: [],
			savedEntries: [],
			recentlyViewed: [],
			categoryRows: [],
			trending: [],
			newThisWeek: [],
			hasPersonalization: false,
		};
	}
}

export default async function DashboardPage() {
	const session = await getServerSession();
	// layout redirects if no session; this is a type-safety guard
	if (!session) {
		return null;
	}

	const [data, customerState] = await Promise.all([
		fetchDashboardData(),
		getPayment(),
	]);

	const hasProSubscription =
		(customerState?.activeSubscriptions?.length ?? 0) > 0;

	return (
		<PageShell>
			<DashboardClient
				data={data}
				hasProSubscription={hasProSubscription}
				session={session}
			/>
		</PageShell>
	);
}
