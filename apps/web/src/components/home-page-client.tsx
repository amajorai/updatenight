"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronRight } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type FormEvent, Fragment, useMemo, useState } from "react";
import type { DiscoveryEntry } from "@/src/components/discovery";
import {
	DiscoveryRow,
	DiscoveryShell,
	entryHref,
} from "@/src/components/discovery";
import { authClient } from "@/src/lib/auth-client";

const MorphSlider = dynamic(() => import("@/src/components/morph-slider"), {
	ssr: false,
});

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

const MORPH_SLIDER_HERO_IMAGE = "/morph-slider-hero.webp";
const MORPH_SLIDER_FALLBACK_IMAGES = [
	"/morph-slider-fallback-blue.webp",
	"/morph-slider-fallback-violet.webp",
	"/morph-slider-fallback-teal.webp",
	"/morph-slider-fallback-amber.webp",
] as const;

function toMorphSliderImage(url: string): string {
	return `/_next/image?url=${encodeURIComponent(url)}&w=1200&q=75`;
}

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
	const [waitlistState, setWaitlistState] = useState<
		"idle" | "submitting" | "success" | "error"
	>("idle");

	async function handleWaitlistSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = new FormData(event.currentTarget).get("email");
		if (typeof email !== "string") {
			return;
		}

		setWaitlistState("submitting");
		try {
			const response = await fetch(
				`${process.env.NEXT_PUBLIC_SERVER_URL}/api/waitlist`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ email, source: "directory" }),
				}
			);
			if (!response.ok) {
				throw new Error("Could not subscribe right now. Please try again.");
			}
			setWaitlistState("success");
		} catch {
			setWaitlistState("error");
		}
	}

	const stats = [
		{ count: toolCount, label: "tools" },
		{ count: skillCount, label: "skills" },
		{ count: mcpCount, label: "MCPs" },
		{ count: newsCount, label: "news" },
	].filter((stat) => stat.count > 0);

	return (
		<div className="absolute inset-0 z-[2] flex flex-col items-center justify-center bg-black/40 p-6 text-center text-white sm:p-10">
			<h1 className="font-medium text-2xl tracking-tight sm:text-4xl">
				The missing directory for builders.
			</h1>
			<p className="mx-auto mt-2 max-w-md text-sm text-white/75 sm:text-base">
				Discover tools, agent skills, MCP servers, and component libraries in
				one place. Curated by humans.
			</p>
			{stats.length > 0 && (
				<div className="mt-3 flex items-center gap-2 text-white/55 text-xs">
					{stats.map((stat, index) => (
						<Fragment key={stat.label}>
							{index > 0 && <span aria-hidden="true">·</span>}
							<span>
								{stat.count.toLocaleString()} {stat.label}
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
				onSubmit={handleWaitlistSubmit}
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
					disabled={waitlistState === "submitting"}
					type="submit"
				>
					{waitlistState === "submitting" ? "Subscribing…" : "Subscribe"}
				</Button>
			</form>
			{waitlistState === "success" && (
				<p className="mt-2 text-foreground/65 text-xs" role="status">
					You're on the list. We'll send the weekly digest.
				</p>
			)}
			{waitlistState === "error" && (
				<p className="mt-2 text-red-400 text-xs" role="alert">
					Could not subscribe right now. Please try again.
				</p>
			)}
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
	const imageEntries = useMemo(() => items.slice(0, 5), [items]);
	const sliderItems = useMemo(
		() => [
			{
				id: "intro",
				image: MORPH_SLIDER_HERO_IMAGE,
				fallbackImage: MORPH_SLIDER_HERO_IMAGE,
			},
			...imageEntries.map((item, index) => {
				const fallbackImage =
					MORPH_SLIDER_FALLBACK_IMAGES[
						index % MORPH_SLIDER_FALLBACK_IMAGES.length
					];
				return {
					id: item._id,
					image: item.ogImage
						? toMorphSliderImage(item.ogImage)
						: fallbackImage,
					fallbackImage,
					caption: item.name,
				};
			}),
		],
		[imageEntries]
	);
	const [current, setCurrent] = useState(0);
	const [paused, setPaused] = useState(false);
	const currentItem = current > 0 ? imageEntries[current - 1] : undefined;

	return (
		<div
			className={cn(
				"group relative mb-10 aspect-[2.5/1] overflow-hidden rounded-xl p-[3px] transition-colors",
				centered ? "mx-auto mt-4 max-w-6xl" : "-mx-4"
			)}
		>
			<div className="relative h-full w-full overflow-hidden rounded-[9px] bg-muted">
				<MorphSlider
					aria-label="Featured Update Night entries"
					autoplay={imageEntries.length > 0 && !paused}
					autoplayDelay={8}
					className="h-full w-full"
					duration={1.05}
					items={sliderItems}
					loop
					onIndexChange={setCurrent}
					radius={9}
					showCaptions={false}
					showControls={imageEntries.length > 0}
					showIndicators={imageEntries.length > 0}
					transition="melt"
				/>
				<div
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-black/75 via-black/25 to-transparent"
				/>
				{currentItem ? (
					<Link
						aria-label={`${currentItem.name}: ${currentItem.tagline}`}
						className="absolute inset-y-0 left-0 z-[2] flex w-1/2 flex-col justify-end p-6 pb-8 text-white sm:p-10 sm:pb-10"
						href={entryHref(currentItem)}
					>
						<p
							aria-live="polite"
							className="font-semibold text-3xl sm:text-4xl"
						>
							{currentItem.name}
						</p>
						<span className="mt-2 line-clamp-2 max-w-xs text-sm text-white/80">
							{currentItem.tagline}
						</span>
						{currentItem.categories.length > 0 && (
							<span className="mt-3 flex flex-wrap gap-1.5">
								{currentItem.categories.slice(0, 3).map((category) => (
									<span
										className="rounded-full bg-white/15 px-2.5 py-0.5 text-white/90 text-xs"
										key={category}
									>
										{category}
									</span>
								))}
							</span>
						)}
					</Link>
				) : (
					<HeroSlide
						mcpCount={mcpCount}
						newsCount={newsCount}
						onInputBlur={() => setPaused(false)}
						onInputFocus={() => setPaused(true)}
						skillCount={skillCount}
						toolCount={toolCount}
					/>
				)}
			</div>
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
		featured.length > 0 ? featured.slice(0, 5) : allEntries.slice(0, 5);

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
