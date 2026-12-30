import type { NewsOutlet } from "@updatenight/types";
import { smallLogo } from "@updatenight/ui/lib/entry-logo";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { CARD_INLINE_LINK } from "@/src/components/card-inline-link";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { OutletImage } from "@/src/components/news/outlet-image";
import { sourceIconUrl } from "@/src/lib/news";
import { publisherHref } from "@/src/lib/publisher-counts";

/** What a story says about where it comes from. */
export interface StorySource {
	outlet?: NewsOutlet;
	sourceName: string;
	sourceUrl: string;
}

/** The profile page of an outlet. */
export function outletHref(outlet: Pick<NewsOutlet, "slug">): string {
	return publisherHref(outlet.slug);
}

/** The name a story's source goes by: its outlet's, else what the story says. */
export function outletName(story: StorySource): string {
	return story.outlet?.name || story.sourceName;
}

/**
 * The picture of a story's source: the outlet's logo, else the site icon by
 * the story's host. `iconSize` is the size asked of the icon service.
 */
export function outletPictureUrl(
	story: StorySource,
	iconSize = 64
): string | undefined {
	const logo = story.outlet?.logo;
	return logo ? smallLogo(logo) : sourceIconUrl(story.sourceUrl, iconSize);
}

/**
 * The small square picture of a story's source; nothing when there is none.
 * Its tile is white in both themes, like every other logo tile: many logos are
 * black on a clear background and would vanish on the dark page. A logo that
 * does not load gives way to the site icon, then to the outlet's first letter.
 */
export function OutletPicture({
	className,
	iconSize,
	size,
	story,
}: {
	className?: string;
	/** Size asked of the site icon service; defaults to 64. */
	iconSize?: number;
	/** Rendered width and height in pixels. */
	size: number;
	story: StorySource;
}) {
	const src = outletPictureUrl(story, iconSize);
	if (!src) {
		return null;
	}
	return (
		<OutletImage
			className={className}
			name={outletName(story)}
			size={size}
			spare={sourceIconUrl(story.sourceUrl, iconSize ?? 64)}
			src={src}
		/>
	);
}

/**
 * The source of a story, optionally with its picture: a link to the outlet's
 * profile when the story has one, plain text as before when it has none.
 * The wrapper has the same layout either way, so the card looks the same.
 */
export function OutletLink({
	children,
	className,
	icon,
	mouseOnly,
	story,
}: {
	/** Replaces the picture and name, for a tile that shows only a picture. */
	children?: ReactNode;
	className?: string;
	/** The picture before the name; none when unset. */
	icon?: { className?: string; iconSize?: number; size: number };
	/**
	 * A second link to the same profile next to the named one, as a picture
	 * for the mouse: out of the tab order and hidden from screen readers.
	 */
	mouseOnly?: boolean;
	story: StorySource;
}) {
	const content = children ?? (
		<>
			{icon && (
				<OutletPicture
					className={icon.className}
					iconSize={icon.iconSize}
					size={icon.size}
					story={story}
				/>
			)}
			<span className="truncate">{outletName(story)}</span>
		</>
	);
	const layout = cn("inline-flex min-w-0 items-center", className);
	if (!story.outlet) {
		return (
			<span aria-hidden={mouseOnly || undefined} className={layout}>
				{content}
			</span>
		);
	}
	return (
		<HoverPreview
			aria-hidden={mouseOnly || undefined}
			className={cn(CARD_INLINE_LINK, layout)}
			href={outletHref(story.outlet)}
			tabIndex={mouseOnly ? -1 : undefined}
			target={{ slug: story.outlet.slug, type: "publisher" }}
		>
			{content}
		</HoverPreview>
	);
}
