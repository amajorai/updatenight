import { useState } from "react";

import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { DiscoveryRow, ViewModeToggle } from "@/components/discovery";
import type { DiscoveryEntry, ViewMode } from "@/components/discovery";
import { PreviewProvider } from "@/components/entry-preview-dialog";
import { HeroCarousel } from "@/components/home/home-hero";
import { NewsSection } from "@/components/home/home-news";

const fetchHomeData = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, Entry, View, News } = await import("@updatenight/db");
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
			categories: e.categories,
			ogImage: e.ogImage,
			sponsored: e.sponsored,
			featured: e.featured,
		});

		// Top categories across all types
		const catAgg = await Entry.aggregate([
			{ $match: { status: "published" } },
			{ $unwind: "$categories" },
			{ $group: { _id: "$categories", count: { $sum: 1 } } },
			{ $sort: { count: -1 } },
			{ $limit: 6 },
		]);

		const [
			rawTools,
			rawSkills,
			rawMcp,
			rawNews,
			rawNew,
			rawFeatured,
			trendingAgg,
			toolCount,
			skillCount,
			mcpCount,
			newsCount,
			...rawCatItems
		] = await Promise.all([
			Entry.find({ kind: "tool", status: "published" })
				.sort({ publishedAt: -1 })
				.limit(16)
				.lean(),
			Entry.find({ kind: "skill", status: "published" })
				.sort({ publishedAt: -1 })
				.limit(16)
				.lean(),
			Entry.find({ kind: "mcp", status: "published" })
				.sort({ publishedAt: -1 })
				.limit(16)
				.lean(),
			News.find({ status: "published" })
				.sort({ postedAt: -1 })
				.limit(6)
				.lean(),
			Entry.find({
				status: "published",
				publishedAt: { $gte: sevenDaysAgo },
			})
				.sort({ publishedAt: -1 })
				.limit(16)
				.lean(),
			Entry.find({ status: "published", featured: true })
				.sort({ publishedAt: -1 })
				.limit(8)
				.lean(),
			// Trending: top viewed this week
			View.aggregate([
				{ $match: { createdAt: { $gte: sevenDaysAgo } } },
				{ $group: { _id: "$entryId", count: { $sum: 1 } } },
				{ $sort: { count: -1 } },
				{ $limit: 16 },
			]),
			Entry.countDocuments({ kind: "tool", status: "published" }),
			Entry.countDocuments({ kind: "skill", status: "published" }),
			Entry.countDocuments({ kind: "mcp", status: "published" }),
			News.countDocuments({ status: "published" }),
			// Per-category entry fetches
			...catAgg.map((cat: { _id: string }) =>
				Entry.find({ status: "published", categories: cat._id })
					.sort({ publishedAt: -1 })
					.limit(16)
					.lean(),
			),
		]);

		// Resolve trending entries
		let trending: DiscoveryEntry[] = [];
		if (trendingAgg.length > 0) {
			const trendingIds = trendingAgg.map((t: { _id: unknown }) => t._id);
			const rawTrending = await Entry.find({
				_id: { $in: trendingIds },
				status: "published",
			}).lean();
			const idMap = new Map(
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				(rawTrending as any[]).map((e) => [e._id.toString(), e]),
			);
			trending = trendingIds
				// biome-ignore lint/suspicious/noExplicitAny: objectId
				.map((id: any) => idMap.get(id.toString()))
				.filter(Boolean)
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				.map((e: any) => mapEntry(e));
		} else {
			// Fallback: sort by viewCount desc
			const rawTrending = await Entry.find({ status: "published" })
				.sort({ viewCount: -1 })
				.limit(16)
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			trending = (rawTrending as any[]).map(mapEntry);
		}

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const mapNews = (n: any) => ({
			_id: n._id.toString(),
			title: n.title,
			summary: n.summary,
			sourceUrl: n.sourceUrl,
			sourceName: n.sourceName,
			postedAt: n.postedAt.toISOString(),
		});

		const categories = catAgg.map(
			(cat: { _id: string }, i: number) => ({
				name: cat._id,
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				items: (rawCatItems[i] as any[]).map(mapEntry),
			}),
		);

		return {
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			tools: (rawTools as any[]).map(mapEntry),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			skills: (rawSkills as any[]).map(mapEntry),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			mcp: (rawMcp as any[]).map(mapEntry),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			news: (rawNews as any[]).map(mapNews),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			newThisWeek: (rawNew as any[]).map(mapEntry),
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			featured: (rawFeatured as any[]).map(mapEntry),
			trending,
			categories,
			toolCount: toolCount as number,
			skillCount: skillCount as number,
			mcpCount: mcpCount as number,
			newsCount: newsCount as number,
		};
	} catch {
		return {
			tools: [],
			skills: [],
			mcp: [],
			news: [],
			newThisWeek: [],
			featured: [],
			trending: [],
			categories: [],
			toolCount: 0,
			skillCount: 0,
			mcpCount: 0,
			newsCount: 0,
		};
	}
});

export const Route = createFileRoute("/")({
	loader: () => fetchHomeData(),
	head: () => ({
		meta: [
			{ title: "Update Night: the social network for builders" },
			{
				name: "description",
				content:
					"Update Night is the social network for builders. Share what you're building, get discovered, find cool projects and tools, and stay up to date on AI.",
			},
		],
	}),
	component: HomePage,
});

function HomePage() {
	const { tools, skills, mcp, news, newThisWeek, featured, trending, categories, toolCount, skillCount, mcpCount, newsCount } =
		Route.useLoaderData();

	const [viewMode, setViewMode] = useState<ViewMode>(() => {
		if (typeof window === "undefined") return "carousel";
		return (localStorage.getItem("discoveryViewMode") as ViewMode) ?? "carousel";
	});

	const [centered, setCentered] = useState(() => {
		if (typeof window === "undefined") return false;
		return localStorage.getItem("discoveryCentered") === "true";
	});

	const handleViewMode = (m: ViewMode) => {
		setViewMode(m);
		localStorage.setItem("discoveryViewMode", m);
	};

	const handleCenteredToggle = () => {
		const next = !centered;
		setCentered(next);
		localStorage.setItem("discoveryCentered", String(next));
	};

	const allEntries = [...tools, ...skills, ...mcp];
	const heroItems =
		featured.filter((e) => e.ogImage).length > 0
			? featured.filter((e) => e.ogImage).slice(0, 6)
			: allEntries.filter((e) => e.ogImage).slice(0, 5);

	return (
		<PreviewProvider>
		<div className={`px-4 pb-8 ${centered ? "mx-auto max-w-6xl" : "w-full"}`}>
			<HeroCarousel centered={centered} items={heroItems} mcpCount={mcpCount} newsCount={newsCount} skillCount={skillCount} toolCount={toolCount} />

			<ViewModeToggle
				centered={centered}
				mode={viewMode}
				onChange={handleViewMode}
				onCenteredToggle={handleCenteredToggle}
			/>

			{/* Trending This Week */}
			{trending.length > 0 && (
				<DiscoveryRow
					items={trending}
					ranked
					title="Trending This Week"
					viewMode={viewMode}
				/>
			)}

			{/* New This Week — cross-type highlight */}
			{newThisWeek.length > 0 && (
				<DiscoveryRow
					items={newThisWeek}
					title="New This Week"
					viewMode={viewMode}
				/>
			)}

			{/* Editor's Picks */}
			{featured.length > 0 && (
				<DiscoveryRow
					items={featured}
					title="Editor's Picks"
					viewMode={viewMode}
				/>
			)}

			{/* Category rows — cross-type */}
			{categories.map((cat) => (
				cat.items.length > 0 && (
					<DiscoveryRow
						items={cat.items}
						key={cat.name}
						title={cat.name}
						viewMode={viewMode}
					/>
				)
			))}

			<NewsSection news={news} />

			{/* Per-type rows */}
			<DiscoveryRow
				href="/tools"
				items={tools}
				title="Tools"
				viewMode={viewMode}
			/>
			<DiscoveryRow
				href="/skills"
				items={skills}
				title="Agent Skills"
				viewMode={viewMode}
			/>
			<DiscoveryRow
				href="/mcp"
				items={mcp}
				title="MCP Servers"
				viewMode={viewMode}
			/>


		</div>
		</PreviewProvider>
	);
}
