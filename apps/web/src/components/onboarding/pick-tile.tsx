"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, X } from "lucide-react";
import { useEffect, useRef } from "react";
import {
	type OnboardingCandidate,
	PICK_KIND_LABEL,
} from "@/src/lib/self-library";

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
	onBroken,
}: {
	bleed?: boolean;
	candidate: Pick<OnboardingCandidate, "logo">;
	className?: string;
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
			{/* biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: a small logo from the maker's or GitHub's host; onError only reports a logo that did not load */}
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
		</span>
	);
}

/**
 * One tile of the onboarding grid: a real entry or news source with its own
 * logo. Tapping it loves it (the tile turns solid and takes a check); the
 * small cross in the corner takes it away and brings another in its place.
 */
export function PickTile({
	candidate,
	fresh,
	onBroken,
	onRemove,
	onToggle,
	picked,
	slot,
}: {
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
					"flex h-full w-full cursor-pointer flex-col items-start gap-3 rounded-2xl p-3 text-left outline-none transition-[background-color,color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] sm:p-4",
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
					className="size-11 sm:size-14"
					onBroken={onBroken}
				/>
				<span className="flex w-full min-w-0 flex-col gap-0.5">
					<span className="line-clamp-2 break-words font-medium text-[13.5px] leading-snug tracking-[-0.01em] sm:text-[14.5px]">
						{candidate.name}
					</span>
					<span
						className={cn(
							"truncate text-[12px] sm:text-[12.5px]",
							picked ? "text-background/60" : "text-foreground/50"
						)}
					>
						{PICK_KIND_LABEL[candidate.kind]}
					</span>
				</span>
			</button>
			{picked ? (
				<span
					aria-hidden="true"
					className="un-pick-check pointer-events-none absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-background text-foreground sm:top-3 sm:right-3"
				>
					<Check className="size-3.5" strokeWidth={3} />
				</span>
			) : (
				<button
					aria-label={`Hide ${candidate.name} and show another`}
					className="absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-full bg-background/80 text-foreground/60 opacity-0 pointer-coarse:opacity-100 outline-none transition-[opacity,background-color,color] hover:bg-background hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover/tile:opacity-100 sm:top-2 sm:right-2"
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
