import type { Metadata } from "next";
import type { DiscoveryEntry } from "@/src/components/discovery";
import HomePageClient from "@/src/components/home-page-client";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Tools, skills, MCP servers and components",
	description:
		"Discover developer tools, agent skills, MCP servers, and component libraries with live previews.",
};

interface NewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
}

interface ApiEntry {
	_id: string;
	categories: string[];
	featured: boolean;
	kind: DiscoveryEntry["kind"];
	name: string;
	ogImage?: string;
	pricing: DiscoveryEntry["pricing"];
	publishedAt?: string;
	sharedAt?: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiNewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics?: string[];
}

interface HomeData {
	categories: { name: string; items: DiscoveryEntry[] }[];
	featured: DiscoveryEntry[];
	libraries: DiscoveryEntry[];
	libraryCount: number;
	mcp: DiscoveryEntry[];
	mcpCount: number;
	news: NewsItem[];
	newsCount: number;
	newThisWeek: DiscoveryEntry[];
	showcase: DiscoveryEntry[];
	skillCount: number;
	skills: DiscoveryEntry[];
	toolCount: number;
	tools: DiscoveryEntry[];
	trending: DiscoveryEntry[];
}

function mapEntry(e: ApiEntry): DiscoveryEntry {
	return {
		_id: e._id,
		kind: e.kind,
		slug: e.slug,
		name: e.name,
		tagline: e.tagline,
		pricing: e.pricing,
		categories: e.categories,
		ogImage: e.ogImage,
		sharedAt: e.sharedAt,
		sponsored: e.sponsored ?? false,
		featured: e.featured ?? false,
	};
}

async function getHomeData(): Promise<HomeData> {
	try {
		const [toolsRes, skillsRes, mcpsRes, newsRes, librariesRes, showcaseRes] =
			await Promise.all([
				serverFetch<{ items: ApiEntry[]; total: number }>(
					"/api/entries?kind=tool&limit=24"
				),
				serverFetch<{ items: ApiEntry[]; total: number }>(
					"/api/entries?kind=skill&limit=24"
				),
				serverFetch<{ items: ApiEntry[]; total: number }>(
					"/api/entries?kind=mcp&limit=24"
				),
				serverFetch<{ items: ApiNewsItem[]; total: number }>(
					"/api/news?limit=6&days=30"
				),
				serverFetch<{ items: ApiEntry[]; total: number }>(
					"/api/entries?kind=component-library&picture=real&limit=12"
				),
				serverFetch<{ items: ApiEntry[]; total: number }>(
					"/api/entries?kind=tool&picture=real&limit=12&withTotal=false"
				),
			]);

		const tools = toolsRes.items.map(mapEntry);
		const skills = skillsRes.items.map(mapEntry);
		const mcp = mcpsRes.items.map(mapEntry);

		const news: NewsItem[] = newsRes.items.map((n) => ({
			_id: n._id,
			title: n.title,
			summary: n.summary,
			sourceUrl: n.sourceUrl,
			sourceName: n.sourceName,
			postedAt: n.postedAt,
		}));

		// Featured: prefer entries with featured flag from first page of tools
		const featuredFromTools = toolsRes.items.filter((e) => e.featured);
		const featured = featuredFromTools.slice(0, 8).map(mapEntry);
		// Most new entries only have GitHub's text previews, so the gallery
		// leads with the newest tools and libraries that have real pictures.
		const libraries = librariesRes.items.map(mapEntry);
		const showcase = showcaseRes.items.map(mapEntry);

		// New this week: filter by publishedAt in the last 7 days
		const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
		const rawAllItems = [
			...toolsRes.items,
			...skillsRes.items,
			...mcpsRes.items,
		];
		const newThisWeekEntries = rawAllItems
			.filter((e) => {
				if (!e.publishedAt) {
					return false;
				}
				return new Date(e.publishedAt).getTime() >= sevenDaysAgo;
			})
			.slice(0, 16)
			.map(mapEntry);

		// Trending: use first tools (highest viewCount order from API is publishedAt desc, use tools as proxy)
		const trending = tools.slice(0, 16);

		// Category aggregation: count categories across all fetched entries
		const catFreq: Record<string, DiscoveryEntry[]> = {};
		for (const entry of rawAllItems) {
			for (const cat of entry.categories) {
				if (!catFreq[cat]) {
					catFreq[cat] = [];
				}
				catFreq[cat].push(mapEntry(entry));
			}
		}
		const categories = Object.entries(catFreq)
			.sort((a, b) => b[1].length - a[1].length)
			.slice(0, 6)
			.map(([name, items]) => ({ name, items: items.slice(0, 16) }));

		return {
			tools,
			skills,
			mcp,
			news,
			newThisWeek: newThisWeekEntries,
			featured,
			libraries,
			showcase,
			libraryCount: librariesRes.total,
			trending,
			categories,
			toolCount: toolsRes.total,
			skillCount: skillsRes.total,
			mcpCount: mcpsRes.total,
			newsCount: newsRes.total,
		};
	} catch {
		return {
			tools: [],
			skills: [],
			mcp: [],
			news: [],
			newThisWeek: [],
			featured: [],
			libraries: [],
			showcase: [],
			libraryCount: 0,
			trending: [],
			categories: [],
			toolCount: 0,
			skillCount: 0,
			mcpCount: 0,
			newsCount: 0,
		};
	}
}

export default async function HomePage() {
	const data = await getHomeData();
	return <HomePageClient {...data} />;
}
