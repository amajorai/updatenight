"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { type CSSProperties, useEffect, useRef, useState } from "react";

/** The 2026 accent hues, the same set the directory and deal monograms use. */
const HUES = [72, 351.9, 320.6, 276, 202.9, 152.9, 122.8];

function hueOf(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) % 9973;
	}
	return HUES[hash % HUES.length] ?? 276;
}

/** A GitHub owner picture fills its tile; a maker logo keeps its margins. */
function fills(src: string): boolean {
	return (
		src.includes("github.com/") || src.includes("avatars.githubusercontent")
	);
}

const TILE =
	"flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px]";

/**
 * The logo of a tool, a source or a sponsor on a small white tile beside its
 * name. Without a logo, or when the logo does not load, the tile shows the
 * first letter of the name on a soft tint of its accent hue instead, so a row
 * never shows a broken picture.
 */
export function RailLogo({
	className,
	name,
	src,
}: {
	className?: string;
	name: string;
	src?: string;
}) {
	const [broken, setBroken] = useState(false);
	const image = useRef<HTMLImageElement>(null);
	// A logo that failed before the page came alive never fires onError.
	useEffect(() => {
		const node = image.current;
		if (node?.complete && node.naturalWidth === 0) {
			setBroken(true);
		}
	}, []);

	if (!src || broken) {
		return (
			<span
				aria-hidden="true"
				className={cn(
					TILE,
					"bg-[oklch(0.94_0.05_var(--h))] font-semibold text-[15px] text-[oklch(0.45_0.14_var(--h))] dark:bg-[oklch(0.33_0.08_var(--h))] dark:text-[oklch(0.9_0.11_var(--h))]",
					className
				)}
				style={{ "--h": hueOf(name) } as CSSProperties}
			>
				{name.trim().charAt(0).toUpperCase() || "?"}
			</span>
		);
	}
	return (
		<span aria-hidden="true" className={cn(TILE, "bg-white", className)}>
			{/* biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: a small logo from the maker's or GitHub's host; onError only swaps in the monogram */}
			<img
				alt=""
				className={cn(
					"size-full",
					fills(src) ? "object-cover" : "object-contain p-[16%]"
				)}
				decoding="async"
				height={36}
				loading="lazy"
				onError={() => setBroken(true)}
				ref={image}
				src={src}
				width={36}
			/>
		</span>
	);
}
