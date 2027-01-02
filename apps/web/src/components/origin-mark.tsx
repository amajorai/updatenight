import type { ItemOrigin } from "@updatenight/types/origin";
import { Badge } from "@updatenight/ui/components/badge";
import { cn } from "@updatenight/ui/lib/utils";
import { CURATOR } from "@/src/lib/curator";

/** What each origin says in full, for hover and screen readers. */
export const ORIGIN_LABELS: Record<ItemOrigin, string> = {
	auto: "Found automatically by Update Night",
	curated: `Curated by ${CURATOR.name}`,
};

/** The origin when it is "curated", the only one that gets a tag. */
export function curatedOrigin(
	origin: ItemOrigin | null | undefined
): "curated" | undefined {
	return origin === "curated" ? origin : undefined;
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
 * The curated tag: the curator's picture and "Curated" when a person picked
 * an entry or a story. The full name is in the hover text and for screen
 * readers. Items the automation found carry no tag, so this renders nothing
 * unless the origin is "curated".
 *
 * - "pill": a badge, for the first line of a feed row.
 * - "inline": a quiet fact, for the line under a card or a story.
 * - "full": "Curated by Jia Wei", for pages.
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
	if (origin !== "curated") {
		return null;
	}
	const label = ORIGIN_LABELS.curated;
	if (variant === "pill") {
		return (
			<Badge
				className={className}
				data-origin={origin}
				mark={<CuratorAvatar className="size-[18px]" />}
				title={label}
			>
				<span className="sr-only">{label}</span>
				<span aria-hidden="true">Curated</span>
			</Badge>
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
			<CuratorAvatar className={variant === "full" ? "size-5" : "size-3.5"} />
			<span className="sr-only">{label}</span>
			<span aria-hidden="true" className="truncate">
				{variant === "full" ? label : "Curated"}
			</span>
		</span>
	);
}
