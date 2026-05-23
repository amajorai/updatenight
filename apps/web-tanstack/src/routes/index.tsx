import { Fragment, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DiscoveryRow, ViewModeToggle } from "@/components/discovery";
import type { DiscoveryEntry, ViewMode } from "@/components/discovery";
import { PreviewProvider } from "@/components/entry-preview-dialog";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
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
			{ title: "Update Night — AI Tools, Skills & MCP Servers" },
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

const TOTAL_SLIDES_WITH_HERO = (itemCount: number) => itemCount + 1;

type HeroSlideProps = {
	onInputFocus: () => void;
	onInputBlur: () => void;
	toolCount: number;
	skillCount: number;
	mcpCount: number;
	newsCount: number;
};

function HeroSlide({ onInputFocus, onInputBlur, toolCount, skillCount, mcpCount, newsCount }: HeroSlideProps) {
	const { data: session } = authClient.useSession();

	const stats = [
		{ count: toolCount, label: "tools" },
		{ count: skillCount, label: "skills" },
		{ count: mcpCount, label: "MCPs" },
		{ count: newsCount, label: "news" },
	].filter((s) => s.count > 0);

	return (
		<div className="absolute inset-0 flex flex-col items-center justify-center p-6 sm:p-10 text-center [background:radial-gradient(125%_125%_at_50%_0%,transparent_40%,var(--color-blue-600),var(--color-white)_100%)]">
			<h1 className="font-medium text-2xl tracking-tight text-foreground sm:text-4xl">
				The missing directory for builders.
			</h1>
			<p className="mt-2 max-w-md text-sm text-foreground/55 sm:text-base mx-auto">
				Discover the best tools, agent skills, and MCP servers, all in one place. Curated by humans.
			</p>
			{stats.length > 0 && (
				<div className="mt-3 flex items-center gap-2 text-xs text-foreground/35">
					{stats.map((s, i) => (
						<Fragment key={s.label}>
							{i > 0 && <span aria-hidden="true">·</span>}
							<span>{s.count.toLocaleString()} {s.label}</span>
						</Fragment>
					))}
				</div>
			)}
			{!session && (
				<div className="mt-5 flex items-center gap-3">
					<Link
						className={buttonVariants({ variant: "default" })}
						to="/signup"
					>
						Get Access
					</Link>
					<Link
						className={buttonVariants({ variant: "ghost" })}
						to="/login"
					>
						Sign In
					</Link>
				</div>
			)}
			<form
				className="mt-5 mx-auto flex w-full max-w-sm flex-col items-center gap-2 sm:flex-row"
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
					className="flex-1 rounded-lg focus-visible:ring-foreground/20"
					name="email"
					onBlur={onInputBlur}
					onFocus={onInputFocus}
					placeholder="your@email.com"
					required
					type="email"
				/>
				<Button className="w-full rounded-lg sm:w-auto" type="submit" variant="default">
					Subscribe
				</Button>
			</form>
			<p className="mt-2 text-foreground/40 text-xs">Weekly digest, no noise.</p>
		</div>
	);
}

type HeroCarouselProps = {
	items: DiscoveryEntry[];
	centered?: boolean;
	toolCount: number;
	skillCount: number;
	mcpCount: number;
	newsCount: number;
};

function HeroCarousel({ items, centered, toolCount, skillCount, mcpCount, newsCount }: HeroCarouselProps) {
	const total = TOTAL_SLIDES_WITH_HERO(items.length);
	const [current, setCurrent] = useState(0);
	const [paused, setPaused] = useState(false);
	const currentOgImage = current > 0 ? items[current - 1]?.ogImage : undefined;

	useEffect(() => {
		if (paused) return;
		const t = setInterval(
			() => setCurrent((i) => (i + 1) % total),
			8000,
		);
		return () => clearInterval(t);
	}, [total, paused]);

	const renderSlide = () => {
		if (current === 0) return <HeroSlide mcpCount={mcpCount} newsCount={newsCount} onInputBlur={() => setPaused(false)} onInputFocus={() => setPaused(true)} skillCount={skillCount} toolCount={toolCount} />;
		const item = items[current - 1];
		return (
			<Link params={{ slug: item.slug }} to={`/${item.kind}s/$slug` as "/tools/$slug"} className="absolute inset-0">
				{item.ogImage ? (
					<>
						{/* Ambient color layer: blurred copy bleeds image colors into the background */}
						<img
							alt=""
							aria-hidden
							className="pointer-events-none absolute -inset-16 h-[calc(100%+8rem)] w-[calc(100%+8rem)] object-cover blur-3xl saturate-[400%] opacity-70 mix-blend-color"
							src={item.ogImage}
						/>
						{/* Main image — right side, faded at all edges */}
						<img
							alt={item.name}
							className="absolute right-0 top-0 h-full w-[78%] object-cover object-center"
							src={item.ogImage}
							style={{
								maskImage: [
									"linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.2) 8%, rgba(0,0,0,0.6) 18%, black 30%, black 62%, rgba(0,0,0,0.6) 76%, rgba(0,0,0,0.2) 88%, transparent 100%)",
									"linear-gradient(to right, transparent 0%, rgba(0,0,0,0.4) 5%, rgba(0,0,0,0.85) 10%, black 16%)",
								].join(", "),
								maskComposite: "intersect",
								WebkitMaskImage: [
									"linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.2) 8%, rgba(0,0,0,0.6) 18%, black 30%, black 62%, rgba(0,0,0,0.6) 76%, rgba(0,0,0,0.2) 88%, transparent 100%)",
									"linear-gradient(to right, transparent 0%, rgba(0,0,0,0.4) 5%, rgba(0,0,0,0.85) 10%, black 16%)",
								].join(", "),
								WebkitMaskComposite: "destination-in",
							}}
						/>
					</>
				) : (
					<div className="absolute inset-0 bg-gradient-to-br from-foreground/15 to-foreground/5" />
				)}
				{/* Left vignette so text stays readable */}
				<div className="absolute inset-0" style={{ background: "linear-gradient(to right, var(--color-background) 18%, transparent 48%)" }} />
				{/* Text — left side */}
				<div className="absolute inset-y-0 left-0 flex w-1/2 flex-col justify-end p-6 pb-8 sm:p-10 sm:pb-10">
					<h2 className="font-semibold text-3xl text-foreground sm:text-4xl">
						{item.name}
					</h2>
					<p className="mt-2 max-w-xs text-sm text-foreground/60 line-clamp-2">
						{item.tagline}
					</p>
					{item.categories?.length > 0 && (
						<div className="mt-3 flex flex-wrap gap-1.5">
							{item.categories.slice(0, 3).map((cat) => (
								<span
									className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs"
									key={cat}
								>
									{cat}
								</span>
							))}
						</div>
					)}
				</div>
			</Link>
		);
	};

	return (
		<div className={`group relative mb-10 aspect-[2.5/1] rounded-xl overflow-hidden p-[3px] transition-colors ${current > 0 ? "hover:bg-foreground/10" : ""} ${centered ? "mt-4" : "-mx-4"}`}>
			{currentOgImage && (
				<img
					alt=""
					aria-hidden
					className="pointer-events-none absolute inset-0 h-full w-full scale-105 rounded-xl object-cover opacity-0 blur-md saturate-200 transition-opacity duration-500 group-hover:opacity-100"
					src={currentOgImage}
				/>
			)}
			<div className="relative h-full w-full overflow-hidden rounded-[9px]">
				{renderSlide()}
			</div>
			{total > 1 && (
				<>
					<Button
						aria-label="Previous slide"
						variant="ghost"
						size="icon-sm"
						className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/60 hover:text-white"
						onClick={() =>
							setCurrent((i) => (i - 1 + total) % total)
						}
					>
						<ChevronLeft className="h-4 w-4" />
					</Button>
					<Button
						aria-label="Next slide"
						variant="ghost"
						size="icon-sm"
						className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/60 hover:text-white"
						onClick={() => setCurrent((i) => (i + 1) % total)}
					>
						<ChevronRight className="h-4 w-4" />
					</Button>
					<div className="absolute bottom-4 right-5 flex items-center gap-1.5">
						{Array.from({ length: total }).map((_, i) =>
							i === current ? (
								<button
									aria-label={`Go to slide ${i + 1}`}
									className="relative h-1.5 w-4 overflow-hidden rounded-full bg-white/30"
									key={i}
									onClick={() => setCurrent(i)}
								>
									<div
										key={current}
										className="absolute inset-y-0 left-0 rounded-full bg-white"
										style={{
											animation: "carousel-fill 8s linear forwards",
											animationPlayState: paused ? "paused" : "running",
										}}
									/>
								</button>
							) : (
								<button
									aria-label={`Go to slide ${i + 1}`}
									className="h-1.5 w-1.5 rounded-full bg-white/40 transition-colors hover:bg-white/60"
									key={i}
									onClick={() => setCurrent(i)}
								/>
							)
						)}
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
					className="flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
					to="/news"
				>
					All news <ChevronRight className="h-3 w-3" />
				</Link>
			</div>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{news.map((item) => (
					<a
						className="group rounded-lg border border-border/50 bg-foreground/3 p-4 transition-colors hover:border-foreground/20 hover:bg-foreground/6"
						href={appendRef(item.sourceUrl)}
						key={item._id}
						rel="noopener noreferrer"
						target="_blank"
					>
						<h3 className="mb-1.5 line-clamp-2 font-medium text-sm text-foreground leading-snug transition-colors group-hover:text-foreground/70">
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
