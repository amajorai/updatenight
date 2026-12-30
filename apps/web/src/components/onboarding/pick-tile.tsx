"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { OnboardingCandidate } from "@/src/lib/self-library";

/** A GitHub owner picture fills its chip; a maker logo keeps its margins. */
function isAvatar(logo: string): boolean {
	return (
		logo.includes("avatars.githubusercontent.com") ||
		logo.includes("github.com/")
	);
}

/**
 * The logo of a candidate on a small white chip, as on the catalog cards.
 * `bleed` drops the margin round a maker's logo so it fills the chip edge to
 * edge, as the feed shows a source's picture.
 */
export function PickLogo({
	bleed = false,
	candidate,
	className,
	letter,
	onBroken,
}: {
	bleed?: boolean;
	candidate: Pick<OnboardingCandidate, "logo">;
	className?: string;
	/** Stands in for a logo that did not load. */
	letter?: string;
	/** The logo did not load. */
	onBroken?: () => void;
}) {
	const avatar = isAvatar(candidate.logo);
	const image = useRef<HTMLImageElement>(null);
	// A logo that failed before the page came alive never fires onError.
	useEffect(() => {
		const node = image.current;
		if (node?.complete && node.naturalWidth === 0) {
			onBroken?.();
		}
	}, [onBroken]);
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-black/[0.06] dark:ring-white/[0.1]",
				className
			)}
		>
			{letter ? (
				<span className="font-medium text-[17px] text-black/60">{letter}</span>
			) : (
				/* biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: a small logo from the maker's or GitHub's host; onError only reports a logo that did not load */
				<img
					alt=""
					className={cn(
						"size-full",
						avatar || bleed ? "object-cover" : "object-contain p-[14%]"
					)}
					decoding="async"
					height={56}
					loading="lazy"
					onError={onBroken}
					ref={image}
					src={candidate.logo}
					width={56}
				/>
			)}
		</span>
	);
}

/**
 * One minimal tile of the onboarding grid: logo and name only. Tapping loves
 * it (solid fill with a check); a quiet corner cross, shown on hover,
 * keyboard focus or touch, swaps the tile for another.
 */
export function PickTile({
	broken = false,
	candidate,
	fresh,
	onBroken,
	onRemove,
	onToggle,
	picked,
	slot,
}: {
	/** Its logo did not load and no other tile waits: show its first letter. */
	broken?: boolean;
	candidate: OnboardingCandidate;
	/** The tile just came in for a removed one: rise in. */
	fresh: boolean;
	/** Its logo did not load: the grid swaps it for another. */
	onBroken: () => void;
	onRemove: () => void;
	onToggle: () => void;
	picked: boolean;
	/** The place in the grid, kept by the tile that comes in for this one. */
	slot: number;
}) {
	return (
		<li
			className={cn("group/tile relative", fresh && "un-arrive")}
			data-slot={slot}
		>
			<button
				aria-pressed={picked}
				className={cn(
					"flex h-full w-full cursor-pointer flex-col items-start gap-3 rounded-2xl p-3.5 text-left outline-none transition-[background-color,color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98] sm:p-4",
					picked
						? "bg-foreground text-background"
						: "bg-frame text-foreground hover:bg-frame-hover"
				)}
				data-pick-toggle=""
				onClick={onToggle}
				type="button"
			>
				<PickLogo
					candidate={candidate}
					className="size-11 ring-0 sm:size-12 dark:ring-0"
					letter={broken ? candidate.name.charAt(0).toUpperCase() : undefined}
					onBroken={onBroken}
				/>
				<span className="w-full truncate font-medium text-[14px] leading-snug tracking-[-0.01em]">
					{candidate.name}
				</span>
			</button>
			{picked ? (
				<span
					aria-hidden="true"
					className="un-pick-check pointer-events-none absolute top-3 right-3 text-background"
				>
					<Check className="size-5" />
				</span>
			) : (
				<button
					aria-label={`Hide ${candidate.name} and show another`}
					className="absolute top-0 right-0 flex size-11 cursor-pointer items-center justify-center rounded-full text-foreground/60 opacity-0 pointer-coarse:opacity-100 outline-none transition-[opacity,color] hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/tile:opacity-100"
					data-pick-remove=""
					onClick={onRemove}
					type="button"
				>
					<X aria-hidden="true" className="size-3.5" />
				</button>
			)}
		</li>
	);
}
