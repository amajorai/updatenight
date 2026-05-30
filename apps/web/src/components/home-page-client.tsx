"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import type { DiscoveryEntry } from "@/src/components/discovery";
import {
	DiscoveryRow,
	DiscoveryShell,
	entryHref,
} from "@/src/components/discovery";
import { authClient } from "@/src/lib/auth-client";

interface NewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
}

interface HomePageClientProps {
	categories: { name: string; items: DiscoveryEntry[] }[];
	featured: DiscoveryEntry[];
	mcp: DiscoveryEntry[];
	mcpCount: number;
	news: NewsItem[];
	newsCount: number;
	newThisWeek: DiscoveryEntry[];
	skillCount: number;
	skills: DiscoveryEntry[];
	toolCount: number;
	tools: DiscoveryEntry[];
	trending: DiscoveryEntry[];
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

const TOTAL_SLIDES_WITH_HERO = (itemCount: number) => itemCount + 1;

// Average perceived luminance (0-255) above which an OG image counts as "light",
// so the overlaid text switches to black; darker images use white text.
const LIGHT_LUMA_THRESHOLD = 145;
const LUMA_SAMPLE_SIZE = 32;

interface HeroSlideProps {
	mcpCount: number;
	newsCount: number;
	onInputBlur: () => void;
	onInputFocus: () => void;
	skillCount: number;
	toolCount: number;
}

function HeroSlide({
	onInputFocus,
	onInputBlur,
	toolCount,
	skillCount,
	mcpCount,
	newsCount,
}: HeroSlideProps) {
	const { data: session } = authClient.useSession();

	const stats = [
		{ count: toolCount, label: "tools" },
		{ count: skillCount, label: "skills" },
		{ count: mcpCount, label: "MCPs" },
		{ count: newsCount, label: "news" },
	].filter((s) => s.count > 0);

	return (
		<div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center [background:radial-gradient(125%_125%_at_50%_0%,transparent_40%,var(--color-blue-600),var(--color-white)_100%)] sm:p-10">
			<h1 className="font-medium text-2xl text-foreground tracking-tight sm:text-4xl">
				The missing directory for builders.
			</h1>
			<p className="mx-auto mt-2 max-w-md text-foreground/55 text-sm sm:text-base">
				Discover the best tools, agent skills, and MCP servers, all in one
				place. Curated by humans.
			</p>
			{stats.length > 0 && (
				<div className="mt-3 flex items-center gap-2 text-foreground/35 text-xs">
					{stats.map((s, i) => (
						<Fragment key={s.label}>
							{i > 0 && <span aria-hidden="true">·</span>}
							<span>
								{s.count.toLocaleString()} {s.label}
							</span>
						</Fragment>
					))}
				</div>
			)}
			{!session && (
				<div className="mt-5 flex items-center gap-3">
					<Link
						className={buttonVariants({ variant: "default" })}
						href="/signup"
					>
						Get Access
					</Link>
					<Link className={buttonVariants({ variant: "ghost" })} href="/login">
						Sign In
					</Link>
				</div>
			)}
			<form
				className="mx-auto mt-5 flex w-full max-w-sm flex-col items-center gap-2 sm:flex-row"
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
				<Button
					className="w-full rounded-lg sm:w-auto"
					type="submit"
					variant="default"
				>
					Subscribe
				</Button>
			</form>
			<p className="mt-2 text-foreground/40 text-xs">
				Weekly digest, no noise.
			</p>
		</div>
	);
}

interface HeroCarouselProps {
	centered?: boolean;
	items: DiscoveryEntry[];
	mcpCount: number;
	newsCount: number;
	skillCount: number;
	toolCount: number;
}

function HeroCarousel({
	items,
	centered,
	toolCount,
	skillCount,
	mcpCount,
	newsCount,
}: HeroCarouselProps) {
	const total = TOTAL_SLIDES_WITH_HERO(items.length);
	const [current, setCurrent] = useState(0);
	const [paused, setPaused] = useState(false);
	// Maps an OG image URL to whether it is light (true) or dark (false), so the
	// overlaid text can pick pure black or white for consistent contrast.
	const [lightMap, setLightMap] = useState<Record<string, boolean>>({});
	const currentOgImage = current > 0 ? items[current - 1]?.ogImage : undefined;

	useEffect(() => {
		if (paused) {
			return;
		}
		const t = setInterval(() => setCurrent((i) => (i + 1) % total), 8000);
		return () => clearInterval(t);
	}, [total, paused]);

	// Sample each carousel image's brightness once (via the same-origin Next image
	// optimizer so the canvas is not tainted by cross-origin sources).
	useEffect(() => {
		let cancelled = false;
		const sample = (url: string) => {
			const img = new Image();
			img.onload = () => {
				try {
					const canvas = document.createElement("canvas");
					canvas.width = LUMA_SAMPLE_SIZE;
					canvas.height = LUMA_SAMPLE_SIZE;
					const ctx = canvas.getContext("2d");
					if (!ctx) {
						return;
					}
					ctx.drawImage(img, 0, 0, LUMA_SAMPLE_SIZE, LUMA_SAMPLE_SIZE);
					const { data } = ctx.getImageData(
						0,
						0,
						LUMA_SAMPLE_SIZE,
						LUMA_SAMPLE_SIZE
					);
					let sum = 0;
					for (let i = 0; i < data.length; i += 4) {
						sum +=
							0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
					}
					const isLight = sum / (data.length / 4) > LIGHT_LUMA_THRESHOLD;
					if (!cancelled) {
						setLightMap((prev) =>
							url in prev ? prev : { ...prev, [url]: isLight }
						);
					}
				} catch {
					// Sampling can fail (e.g. decode error); leave unset to default to white.
				}
			};
			img.src = `/_next/image?url=${encodeURIComponent(url)}&w=64&q=75`;
		};
		for (const it of items) {
			if (it.ogImage) {
				sample(it.ogImage);
			}
		}
		return () => {
			cancelled = true;
		};
	}, [items]);

	const renderSlide = () => {
		if (current === 0) {
			return (
				<HeroSlide
					mcpCount={mcpCount}
					newsCount={newsCount}
					onInputBlur={() => setPaused(false)}
					onInputFocus={() => setPaused(true)}
					skillCount={skillCount}
					toolCount={toolCount}
				/>
			);
		}
		const item = items[current - 1];
		// Light image -> black text, dark image -> white text. Defaults to white
		// until the brightness sample resolves.
		const isLight = item.ogImage ? Boolean(lightMap[item.ogImage]) : false;
		return (
			<Link className="absolute inset-0" href={entryHref(item)}>
				{item.ogImage ? (
					<>
						{/* biome-ignore lint/performance/noImgElement: dynamic OG image URL */}
						{/* biome-ignore lint/correctness/useImageSize: image-derived fade backdrop */}
						<img
							alt=""
							aria-hidden
							className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl"
							src={item.ogImage}
						/>
						{/* biome-ignore lint/performance/noImgElement: dynamic OG image URL */}
						{/* biome-ignore lint/correctness/useImageSize: fills container via CSS */}
						<img
							alt={item.name}
							className="absolute top-0 right-0 h-full w-[78%] object-cover object-center"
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
				<div className="absolute inset-y-0 left-0 flex w-1/2 flex-col justify-end p-6 pb-8 sm:p-10 sm:pb-10">
					<h2
						className={`font-semibold text-3xl sm:text-4xl ${isLight ? "text-black" : "text-white"}`}
					>
						{item.name}
					</h2>
					<p
						className={`mt-2 line-clamp-2 max-w-xs text-sm ${isLight ? "text-black/70" : "text-white/85"}`}
					>
						{item.tagline}
					</p>
					{item.categories?.length > 0 && (
						<div className="mt-3 flex flex-wrap gap-1.5">
							{item.categories.slice(0, 3).map((cat) => (
								<span
									className={`rounded-full px-2.5 py-0.5 text-xs ${isLight ? "bg-black/10 text-black/80" : "bg-white/20 text-white"}`}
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
		<div
			className={`group relative mb-10 aspect-[2.5/1] overflow-hidden rounded-xl p-[3px] transition-colors ${current > 0 ? "hover:bg-foreground/10" : ""} ${centered ? "mt-4" : "-mx-4"}`}
		>
			{currentOgImage && (
				// biome-ignore lint/performance/noImgElement: dynamic OG image URL
				// biome-ignore lint/correctness/useImageSize: decorative hover effect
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
						className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-black/40 text-white opacity-0 transition-opacity hover:bg-black/60 hover:text-white active:-translate-y-1/2! group-hover:opacity-100"
						onClick={() => setCurrent((i) => (i - 1 + total) % total)}
						size="icon-sm"
						variant="ghost"
					>
						<ChevronLeft className="h-4 w-4" />
					</Button>
					<Button
						aria-label="Next slide"
						className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-black/40 text-white opacity-0 transition-opacity hover:bg-black/60 hover:text-white active:-translate-y-1/2! group-hover:opacity-100"
						onClick={() => setCurrent((i) => (i + 1) % total)}
						size="icon-sm"
						variant="ghost"
					>
						<ChevronRight className="h-4 w-4" />
					</Button>
					<div className="absolute right-5 bottom-4 flex items-center gap-1.5">
						{Array.from({ length: total }, (_, i) => `dot-${i}`).map(
							(dotKey, i) =>
								i === current ? (
									<button
										aria-label={`Go to slide ${i + 1}`}
										className="relative h-1.5 w-4 overflow-hidden rounded-full bg-white/30"
										key={dotKey}
										onClick={() => setCurrent(i)}
										type="button"
									>
										<div
											className="absolute inset-y-0 left-0 rounded-full bg-white"
											key={current}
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
										key={dotKey}
										onClick={() => setCurrent(i)}
										type="button"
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
	if (!news.length) {
		return null;
	}
	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-semibold text-base text-foreground">Recent News</h2>
				<Link
					className="flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
					href="/news"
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
						<h3 className="mb-1.5 line-clamp-2 font-medium text-foreground text-sm leading-snug transition-colors group-hover:text-foreground/70">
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

export default function HomePageClient({
	tools,
	skills,
	mcp,
	news,
	newThisWeek,
	featured,
	trending,
	categories,
	toolCount,
	skillCount,
	mcpCount,
	newsCount,
}: HomePageClientProps) {
	const allEntries = [...tools, ...skills, ...mcp];
	const heroItems =
		featured.filter((e) => e.ogImage).length > 0
			? featured.filter((e) => e.ogImage).slice(0, 6)
			: allEntries.filter((e) => e.ogImage).slice(0, 5);

	return (
		<DiscoveryShell storageKey="discovery">
			{({ viewMode, centered }) => (
				<>
					<HeroCarousel
						centered={centered}
						items={heroItems}
						mcpCount={mcpCount}
						newsCount={newsCount}
						skillCount={skillCount}
						toolCount={toolCount}
					/>

					{trending.length > 0 && (
						<DiscoveryRow
							items={trending}
							ranked
							title="Trending This Week"
							viewMode={viewMode}
						/>
					)}

					{newThisWeek.length > 0 && (
						<DiscoveryRow
							items={newThisWeek}
							title="New This Week"
							viewMode={viewMode}
						/>
					)}

					{featured.length > 0 && (
						<DiscoveryRow
							items={featured}
							title="Editor's Picks"
							viewMode={viewMode}
						/>
					)}

					{categories.map(
						(cat) =>
							cat.items.length > 0 && (
								<DiscoveryRow
									items={cat.items}
									key={cat.name}
									title={cat.name}
									viewMode={viewMode}
								/>
							)
					)}

					<NewsSection news={news} />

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
				</>
			)}
		</DiscoveryShell>
	);
}
