"use client";

import {
	githubAvatarUrl,
	githubRepoFromImage,
} from "@updatenight/ui/components/entry-card-media";
import Link from "next/link";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";

export interface HeroShelf {
	count: number;
	href: string;
	label: string;
	sample?: DiscoveryEntry;
}

/** A small round picture for a shelf chip: the first entry's image or avatar. */
function chipThumb(entry: DiscoveryEntry | undefined): string | undefined {
	if (!entry) {
		return;
	}
	const src = entry.ogImage ?? entry.screenshots?.[0];
	const repo = githubRepoFromImage(src);
	if (repo) {
		return githubAvatarUrl(repo.owner, 48);
	}
	return src
		? `/_next/image?url=${encodeURIComponent(src)}&w=64&q=70`
		: undefined;
}

export function HomeHero({
	shelves,
	total,
}: {
	shelves: HeroShelf[];
	total: number;
}) {
	return (
		<section className="px-4 pt-10 pb-12 text-center sm:pt-16 sm:pb-16">
			<p className="inline-flex h-8 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-foreground/65">
				<span aria-hidden="true" className="size-2 rounded-full accent-drift" />
				New every day
				{total > 0 && (
					<>
						<span aria-hidden="true" className="text-foreground/25">
							/
						</span>
						{total.toLocaleString()} picks
					</>
				)}
			</p>
			<h1 className="mx-auto mt-6 max-w-4xl font-medium text-[36px] text-foreground leading-[1.02] tracking-[-0.04em] sm:text-[60px]">
				Find your next <br className="hidden sm:block" />
				<em className="font-sans text-foreground/55 not-italic tracking-[-0.045em]">
					favourite tool.
				</em>
			</h1>
			<p className="mx-auto mt-5 max-w-md text-[15px] text-foreground/60 leading-relaxed sm:text-base">
				Tools, agent skills, MCP servers and components shared by the Update
				Night community. One short email a week with the best of them.
			</p>
			<SubscribeField source="home-hero" />
			<nav
				aria-label="Browse the catalog"
				className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2"
			>
				{shelves.map((shelf) => {
					const thumb = chipThumb(shelf.sample);
					return (
						<Link
							className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background pr-3.5 pl-1.5 text-[13.5px] text-foreground/70 transition-colors hover:border-foreground/20 hover:text-foreground"
							href={shelf.href}
							key={shelf.href}
						>
							{thumb ? (
								// biome-ignore lint/performance/noImgElement: 24px chip thumbnail
								<img
									alt=""
									className="size-6 rounded-full bg-frame object-cover"
									height={24}
									src={thumb}
									width={24}
								/>
							) : (
								<span className="w-2" />
							)}
							{shelf.label}
							{shelf.count > 0 && (
								<span className="text-foreground/35 tabular-nums">
									{shelf.count.toLocaleString()}
								</span>
							)}
						</Link>
					);
				})}
			</nav>
		</section>
	);
}
