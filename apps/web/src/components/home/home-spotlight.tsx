"use client";

import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { type DiscoveryEntry, entryHref } from "@/src/lib/catalog-entry";

const KIND_LABEL: Record<string, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
};

const ADVANCE_MS = 7000;

/**
 * One big picture at a time, with the name and a short line beside it. Only
 * entries with a real picture belong here.
 */
export function HomeSpotlight({ items }: { items: DiscoveryEntry[] }) {
	const [index, setIndex] = useState(0);
	const [paused, setPaused] = useState(false);
	const count = items.length;

	useEffect(() => {
		if (paused || count < 2) {
			return;
		}
		const timer = setInterval(
			() => setIndex((i) => (i + 1) % count),
			ADVANCE_MS
		);
		return () => clearInterval(timer);
	}, [paused, count]);

	if (count === 0) {
		return null;
	}
	const entry = items[index] ?? items[0];
	const src = entry.ogImage ?? entry.screenshots?.[0];
	const meta = [KIND_LABEL[entry.kind], ...entry.categories.slice(0, 2)].filter(
		Boolean
	);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: only pauses the rotation on hover or focus; the link and dots inside are the interactive parts
		<section
			aria-label="Spotlight"
			aria-roledescription="carousel"
			className="mb-16"
			onBlur={() => setPaused(false)}
			onFocus={() => setPaused(true)}
			onMouseEnter={() => setPaused(true)}
			onMouseLeave={() => setPaused(false)}
		>
			<Link
				className="group/spot grid overflow-hidden rounded-3xl bg-frame outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]"
				href={entryHref(entry)}
			>
				<div className="order-2 flex flex-col p-6 sm:p-9 md:order-1">
					{entry.brand?.logo && (
						<EntryLogoTile
							className="mb-6 size-14 rounded-2xl"
							logo={entry.brand.logo}
							name={entry.name}
						/>
					)}
					<p className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
						Spotlight
					</p>
					<h2 className="mt-2 font-display font-normal text-[40px] text-foreground leading-none tracking-[-0.01em] sm:text-[52px]">
						{entry.name}
					</h2>
					<p className="mt-4 line-clamp-3 max-w-sm text-[15px] text-foreground/65 leading-relaxed">
						{entry.tagline}
					</p>
					<div className="mt-auto flex items-center justify-between gap-4 pt-8">
						<p className="truncate text-[13px] text-foreground/45">
							{meta.join("  ·  ")}
						</p>
						<span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 font-medium text-[13.5px] text-background">
							Open
							<ArrowUpRight aria-hidden="true" className="size-4" />
						</span>
					</div>
				</div>
				<div className="relative order-1 aspect-[40/21] overflow-hidden md:order-2 md:aspect-auto md:min-h-[440px]">
					{src && (
						<Image
							alt=""
							className="object-cover object-top transition-transform duration-700 ease-out group-hover/spot:scale-[1.015]"
							fill
							key={entry._id}
							priority
							sizes="(min-width: 768px) 60vw, 100vw"
							src={src}
						/>
					)}
				</div>
			</Link>
			{count > 1 && (
				<div className="mt-4 flex items-center justify-center gap-1.5">
					{items.map((item, i) => (
						<button
							aria-current={i === index ? "true" : undefined}
							aria-label={`Show ${item.name}`}
							className={cn(
								"h-1.5 rounded-full transition-all duration-300",
								i === index
									? "w-6 bg-foreground/70"
									: "w-1.5 bg-foreground/15 hover:bg-foreground/30"
							)}
							key={item._id}
							onClick={() => setIndex(i)}
							type="button"
						/>
					))}
				</div>
			)}
		</section>
	);
}
