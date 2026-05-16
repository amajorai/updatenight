import { useEffect, useState } from "react";

import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DiscoveryRow } from "@/components/discovery";
import type { DiscoveryEntry } from "@/components/discovery";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";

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
		};
	}
});

export const Route = createFileRoute("/")({
	loader: () => fetchHomeData(),
	head: () => ({
		meta: [
			{ title: "Update Night — AI dev tool directory" },
			{
				name: "description",
				content:
					"The AI development directory. Discover, save, and track tools, agent skills, and MCP servers.",
			},
		],
	}),
	component: HomePage,
});

type NewsItem = {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
};

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

function HeroCarousel({ items }: { items: DiscoveryEntry[] }) {
	const [current, setCurrent] = useState(0);

	useEffect(() => {
		if (items.length <= 1) return;
		const t = setInterval(
			() => setCurrent((i) => (i + 1) % items.length),
			5000,
		);
		return () => clearInterval(t);
	}, [items.length]);

	if (!items.length) {
		return (
			<div className="mb-10 flex aspect-[3/1] items-end overflow-hidden rounded-xl bg-gradient-to-br from-[#F5C518]/10 to-foreground/5 p-6">
				<div>
					<div className="mb-1 inline-block rounded bg-[#F5C518]/10 px-2 py-0.5 text-[#F5C518] text-xs">
						The AI development directory
					</div>
					<h1 className="mt-2 font-semibold text-3xl tracking-tight text-foreground">
						Find it. Save it. Build with it.
					</h1>
					<p className="mt-1 text-sm text-foreground/50">
						Tools, agent skills, and MCP servers — all in one place.
					</p>
				</div>
			</div>
		);
	}

	const item = items[current];

	return (
		<div className="relative mb-10 aspect-[2.5/1] overflow-hidden rounded-xl bg-foreground/5">
			<Link params={{ slug: item.slug }} to={`/${item.kind}s/$slug` as "/tools/$slug"}>
				{item.ogImage ? (
					<img
						alt={item.name}
						className="absolute inset-0 h-full w-full object-cover"
						src={item.ogImage}
					/>
				) : (
					<div className="absolute inset-0 bg-gradient-to-br from-[#F5C518]/15 to-foreground/5" />
				)}
				<div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
				<div className="absolute bottom-0 left-0 p-6 sm:p-8">
					<Badge className="rounded bg-[#F5C518] capitalize text-black">
						{item.kind}
					</Badge>
					<h2 className="mt-2 font-semibold text-2xl text-white sm:text-3xl">
						{item.name}
					</h2>
					<p className="mt-1.5 max-w-lg text-sm text-white/70 line-clamp-2">
						{item.tagline}
					</p>
				</div>
			</Link>
			{items.length > 1 && (
				<>
					<button
						aria-label="Previous slide"
						className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition-colors hover:bg-black/60"
						onClick={() =>
							setCurrent((i) => (i - 1 + items.length) % items.length)
						}
					>
						<ChevronLeft className="h-4 w-4" />
					</button>
					<button
						aria-label="Next slide"
						className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition-colors hover:bg-black/60"
						onClick={() => setCurrent((i) => (i + 1) % items.length)}
					>
						<ChevronRight className="h-4 w-4" />
					</button>
					<div className="absolute bottom-4 right-5 flex gap-1.5">
						{items.map((_, i) => (
							<button
								aria-label={`Go to slide ${i + 1}`}
								className={`rounded-full transition-all ${
									i === current
										? "w-4 bg-[#F5C518]"
										: "w-1.5 bg-white/40 hover:bg-white/60"
								} h-1.5`}
								key={i}
								onClick={() => setCurrent(i)}
							/>
						))}
					</div>
				</>
			)}
		</div>
	);
}

function NewsSection({ news }: { news: NewsItem[] }) {
	if (!news.length) return null;
	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-semibold text-base text-foreground">Recent News</h2>
				<Link
					className="flex items-center gap-0.5 text-[#F5C518] text-xs hover:underline"
					to="/news"
				>
					All news <ChevronRight className="h-3 w-3" />
				</Link>
			</div>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{news.map((item) => (
					<a
						className="group rounded-lg border border-border/50 bg-foreground/3 p-4 transition-colors hover:border-[#F5C518]/30 hover:bg-foreground/6"
						href={appendRef(item.sourceUrl)}
						key={item._id}
						rel="noopener noreferrer"
						target="_blank"
					>
						<h3 className="mb-1.5 line-clamp-2 font-medium text-sm text-foreground leading-snug transition-colors group-hover:text-[#F5C518]">
							{item.title}
						</h3>
						<p className="mb-3 line-clamp-2 text-foreground/55 text-xs leading-relaxed">
							{item.summary}
						</p>
						<div className="flex items-center gap-2 text-foreground/35 text-xs">
							<span>{item.sourceName}</span>
							<span>·</span>
							<time dateTime={item.postedAt}>
								{new Date(item.postedAt).toLocaleDateString("en-SG", {
									month: "short",
									day: "numeric",
								})}
							</time>
						</div>
					</a>
				))}
			</div>
		</section>
	);
}

function HomePage() {
	const { tools, skills, mcp, news, newThisWeek, featured, trending, categories } =
		Route.useLoaderData();

	const allEntries = [...tools, ...skills, ...mcp];
	const heroItems =
		featured.filter((e) => e.ogImage).length > 0
			? featured.filter((e) => e.ogImage).slice(0, 6)
			: allEntries.filter((e) => e.ogImage).slice(0, 5);

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<HeroCarousel items={heroItems} />

			{/* Trending This Week */}
			{trending.length > 0 && (
				<DiscoveryRow
					badge="Trending"
					badgeVariant="brand"
					items={trending}
					title="Trending This Week"
				/>
			)}

			{/* New This Week — cross-type highlight */}
			{newThisWeek.length > 0 && (
				<DiscoveryRow
					badge="New"
					badgeVariant="new"
					items={newThisWeek}
					title="New This Week"
				/>
			)}

			{/* Editor's Picks */}
			{featured.length > 0 && (
				<DiscoveryRow
					badge="Picks"
					badgeVariant="brand"
					items={featured}
					title="Editor's Picks"
				/>
			)}

			{/* Category rows — cross-type */}
			{categories.map((cat) => (
				cat.items.length > 0 && (
					<DiscoveryRow
						badgeVariant="category"
						items={cat.items}
						key={cat.name}
						title={cat.name}
					/>
				)
			))}

			<NewsSection news={news} />

			{/* Per-type rows */}
			<DiscoveryRow
				badge="Tools"
				href="/tools"
				items={tools}
				title="AI Tools"
			/>
			<DiscoveryRow
				badge="Skills"
				href="/skills"
				items={skills}
				title="Agent Skills"
			/>
			<DiscoveryRow
				badge="MCP"
				href="/mcp"
				items={mcp}
				title="MCP Servers"
			/>

			{/* Newsletter CTA */}
			<section className="mt-4 rounded-xl bg-foreground/5 p-8 text-center">
				<h2 className="mb-1 font-semibold text-xl tracking-tight">
					Weekly digest, no noise
				</h2>
				<p className="mb-6 text-sm text-foreground/50">
					What matters in AI development, every week. Plain English.
				</p>
				<form
					className="mx-auto flex max-w-sm flex-col items-center gap-2 sm:flex-row"
					onSubmit={(e) => {
						e.preventDefault();
						const fd = new FormData(e.currentTarget);
						const email = fd.get("email") as string;
						fetch("/api/waitlist", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ email }),
						});
					}}
				>
					<Input
						className="flex-1 rounded-lg focus-visible:ring-[#F5C518]/40"
						name="email"
						placeholder="your@email.com"
						required
						type="email"
					/>
					<Button
						className="w-full rounded-lg sm:w-auto"
						type="submit"
						variant="default"
					>
						Subscribe
					</Button>
				</form>
			</section>

			<section className="mt-8 text-center">
				<p className="mb-2 text-sm text-foreground/50">
					Unlimited semantic search, personal library, and more from{" "}
					<span className="tabular-nums text-foreground">S$0.27/day</span>.
				</p>
				<Link
					className="text-[#F5C518] text-sm hover:underline"
					to="/pricing"
				>
					See all plans
				</Link>
			</section>
		</div>
	);
}
