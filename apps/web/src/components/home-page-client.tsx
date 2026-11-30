"use client";

import { githubRepoFromImage } from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { type HeroShelf, HomeHero } from "@/src/components/home/home-hero";
import { HomeNewsBoard } from "@/src/components/home/home-news-board";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import type { NewsItemData } from "@/src/components/news-item";

interface HomePageClientProps {
	categories: { name: string; items: DiscoveryEntry[] }[];
	featured: DiscoveryEntry[];
	libraries: DiscoveryEntry[];
	libraryCount: number;
	mcp: DiscoveryEntry[];
	mcpCount: number;
	news: NewsItemData[];
	newsCount: number;
	newThisWeek: DiscoveryEntry[];
	showcase: DiscoveryEntry[];
	skillCount: number;
	skills: DiscoveryEntry[];
	toolCount: number;
	tools: DiscoveryEntry[];
	trending: DiscoveryEntry[];
}

/** 2 = a real picture, 1 = only a GitHub preview, 0 = nothing. */
function pictureScore(entry: DiscoveryEntry): number {
	const src = entry.ogImage ?? entry.screenshots?.[0];
	if (!src) {
		return 0;
	}
	return githubRepoFromImage(src) ? 1 : 2;
}

/** Entries with real pictures first, keeping the original order otherwise. */
function picturesFirst(items: DiscoveryEntry[]): DiscoveryEntry[] {
	return items
		.map((entry, i) => ({ entry, i, score: pictureScore(entry) }))
		.sort((a, b) => b.score - a.score || a.i - b.i)
		.map(({ entry }) => entry);
}

function uniqueById(items: DiscoveryEntry[]): DiscoveryEntry[] {
	const seen = new Set<string>();
	return items.filter((entry) => {
		if (seen.has(entry._id)) {
			return false;
		}
		seen.add(entry._id);
		return true;
	});
}

function SectionHead({
	title,
	href,
	children,
}: {
	title: string;
	href?: string;
	children?: ReactNode;
}) {
	return (
		<div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
			<h2 className="font-medium text-[15px] text-foreground tracking-[-0.01em]">
				{title}
			</h2>
			<div className="flex items-center gap-4">
				{children}
				{href && (
					<Link
						className="text-[13.5px] text-foreground/50 transition-colors hover:text-foreground"
						href={href}
					>
						See all
					</Link>
				)}
			</div>
		</div>
	);
}

function Gallery({
	items,
	scrollOnPhone = false,
}: {
	items: DiscoveryEntry[];
	scrollOnPhone?: boolean;
}) {
	return (
		<div
			className={cn(
				"gap-x-5 gap-y-9 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
				scrollOnPhone
					? "-mx-4 flex snap-x snap-mandatory overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0"
					: "grid grid-cols-1"
			)}
		>
			{items.map((entry) => (
				<CatalogEntryCard
					className={cn(
						scrollOnPhone && "w-[82%] shrink-0 snap-start sm:w-auto"
					)}
					entry={entry}
					key={entry._id}
				/>
			))}
		</div>
	);
}

const FILTERS = [
	{ id: "all", label: "All" },
	{ id: "tool", label: "Tools" },
	{ id: "skill", label: "Agent skills" },
	{ id: "mcp", label: "MCP servers" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

function RecentlyShared({ pool }: { pool: DiscoveryEntry[] }) {
	const [filter, setFilter] = useState<FilterId>("all");
	const shown = useMemo(
		() =>
			picturesFirst(
				filter === "all" ? pool : pool.filter((e) => e.kind === filter)
			).slice(0, 8),
		[pool, filter]
	);
	const available = FILTERS.filter(
		(f) => f.id === "all" || pool.some((e) => e.kind === f.id)
	);

	return (
		<section className="mb-16">
			<SectionHead href="/tools" title="Recently shared">
				<div
					aria-label="Filter by kind"
					className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]"
					role="toolbar"
				>
					{available.map((f) => (
						<button
							aria-pressed={filter === f.id}
							className={cn(
								"h-8 shrink-0 rounded-full px-3.5 text-[13.5px] transition-colors",
								filter === f.id
									? "bg-foreground text-background"
									: "bg-frame text-foreground/70 hover:bg-frame-hover hover:text-foreground"
							)}
							key={f.id}
							onClick={() => setFilter(f.id)}
							type="button"
						>
							{f.label}
						</button>
					))}
				</div>
			</SectionHead>
			<Gallery items={shown} />
		</section>
	);
}

/** a0, b0, a1, b1, ... for as long as either list lasts. */
function interleave<T>(a: T[], b: T[]): T[] {
	const out: T[] = [];
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		if (a[i]) {
			out.push(a[i]);
		}
		if (b[i]) {
			out.push(b[i]);
		}
	}
	return out;
}

export default function HomePageClient({
	skills,
	mcp,
	news,
	libraries,
	showcase,
	trending,
	toolCount,
	skillCount,
	mcpCount,
}: HomePageClientProps) {
	// Spotlight and the first galleries only take entries with real pictures.
	const spotlight = useMemo(
		() => interleave(showcase.slice(0, 3), libraries.slice(0, 2)),
		[showcase, libraries]
	);
	const pool = useMemo(
		() => uniqueById([...trending, ...skills.slice(0, 8), ...mcp.slice(0, 8)]),
		[trending, skills, mcp]
	);
	const shelves: HeroShelf[] = [
		{ label: "Tools", href: "/tools", count: toolCount, sample: showcase[0] },
		{
			label: "Agent skills",
			href: "/skills",
			count: skillCount,
			sample: skills[0],
		},
		{ label: "MCP servers", href: "/mcp", count: mcpCount, sample: mcp[0] },
		{
			label: "Components",
			href: "/libraries",
			count: 0,
			sample: libraries[0],
		},
		{ label: "News", href: "/news", count: 0 },
	];

	return (
		<div className="mx-auto w-full max-w-[1440px] px-4 pb-20 sm:px-8">
			<HomeHero shelves={shelves} total={toolCount + skillCount + mcpCount} />
			<HomeSpotlight items={spotlight} />
			{showcase.length > 3 && (
				<section className="mb-16">
					<SectionHead href="/tools" title="New tools" />
					<Gallery items={showcase.slice(3, 11)} />
				</section>
			)}
			{libraries.length > 2 && (
				<section className="mb-16">
					<SectionHead href="/libraries" title="Component libraries" />
					<Gallery items={libraries.slice(2, 10)} />
				</section>
			)}
			<HomeNewsBoard news={news} />
			<RecentlyShared pool={pool} />
		</div>
	);
}
