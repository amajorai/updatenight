import type { ItemOrigin } from "@updatenight/types/origin";
import { cn } from "@updatenight/ui/lib/utils";
import { Sparkles } from "lucide-react";
import { CURATOR } from "@/src/lib/curator";

/** What each origin says in full, for hover and screen readers. */
export const ORIGIN_LABELS: Record<ItemOrigin, string> = {
	auto: "Found automatically by Update Night",
	curated: `Curated by ${CURATOR.name}`,
};

/** What a mark says: one word, or in full on a page. */
function originWords(origin: ItemOrigin, full: boolean): string {
	if (origin === "curated") {
		return full ? `Curated by ${CURATOR.name}` : "Curated";
	}
	return full ? "Auto, found by Update Night" : "Auto";
}

/** The curator's picture, round, at the size `className` gives. */
export function CuratorAvatar({ className }: { className?: string }) {
	return (
		// biome-ignore lint/correctness/useImageSize lint/performance/noImgElement: a 96px local picture, sized by className
		<img
			alt=""
			className={cn("shrink-0 rounded-full object-cover", className)}
			src={CURATOR.image}
		/>
	);
}

/**
 * Who found an entry or a story: the curator's picture and "Curated" when a
 * person picked it, "Auto" when the automation found it. The full name is in
 * the hover text and for screen readers. Nothing when the origin is unknown.
 *
 * - "pill": a small pill, for the first line of a feed row.
 * - "inline": a quiet fact, for the line under a card or a story.
 * - "full": "Curated by Jia Wei" or "Auto, found by Update Night", for pages.
 */
export function OriginMark({
	className,
	origin,
	variant = "inline",
}: {
	className?: string;
	origin?: ItemOrigin | null;
	variant?: "full" | "inline" | "pill";
}) {
	if (origin !== "curated" && origin !== "auto") {
		return null;
	}
	const label = ORIGIN_LABELS[origin];
	if (variant === "pill") {
		return (
			<span
				className={cn(
					"inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-frame font-medium text-[11.5px] text-foreground/65 transition-colors duration-200 group-hover/row:bg-frame-hover",
					origin === "curated" ? "pr-2 pl-0.5" : "px-2",
					className
				)}
				data-origin={origin}
				title={label}
			>
				{origin === "curated" ? (
					<CuratorAvatar className="size-4" />
				) : (
					<Sparkles aria-hidden="true" className="size-3" strokeWidth={2} />
				)}
				<span className="sr-only">{label}</span>
				<span aria-hidden="true">{originWords(origin, false)}</span>
			</span>
		);
	}
	return (
		<span
			className={cn(
				"inline-flex min-w-0 shrink-0 items-center gap-1.5",
				className
			)}
			data-origin={origin}
			title={label}
		>
			{origin === "curated" ? (
				<CuratorAvatar className={variant === "full" ? "size-5" : "size-3.5"} />
			) : (
				<Sparkles
					aria-hidden="true"
					className={cn("shrink-0", variant === "full" ? "size-4" : "size-3")}
					strokeWidth={2}
				/>
			)}
			<span className="sr-only">{label}</span>
			<span aria-hidden="true" className="truncate">
				{originWords(origin, variant === "full")}
			</span>
		</span>
	);
}
