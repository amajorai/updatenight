/*
 * What the one image and video viewer (ramka, see media-lightbox.tsx) is
 * given, and the small rules for its words and its chrome. Kept apart from
 * the component so they can be tested without a DOM.
 */

import { embedOf, embedPoster, embedViewerUrl } from "@/src/lib/media";

/** One thing the viewer shows. */
export interface ViewerItem {
	/** The author's own words for it, shown under it. Never made up. */
	caption?: string;
	/** Pixels, 0 when unknown. */
	height: number;
	/** Names the item for a screen reader. */
	alt: string;
	id: string;
	kind: "embed" | "image" | "video";
	/** The still of a video or an embed. */
	poster?: string;
	/** The picture or video file, or the player address of an embed. */
	src: string;
	/** A smaller picture for the thumbnail row, when there is one. */
	thumb?: string;
	width: number;
}

/** Shape given to an item whose size is not known: wide, like a screenshot. */
export const FALLBACK_SIZE = { height: 720, width: 1280 } as const;

/** A gallery shows its row of thumbnails from this many items. */
export const THUMBNAILS_FROM = 4;

/** The size to lay an item out at before it has loaded. */
export function viewerSize(item: { height: number; width: number }): {
	height: number;
	width: number;
} {
	return item.width > 0 && item.height > 0
		? { height: item.height, width: item.width }
		: FALLBACK_SIZE;
}

/** "3 of 12", or nothing for a single item, where a count is noise. */
export function counterLabel(current: number, total: number): string | null {
	return total > 1 ? `${current} of ${total}` : null;
}

/** Whether the row of thumbnails is shown. */
export function showThumbnails(count: number): boolean {
	return count >= THUMBNAILS_FROM;
}

/** The name of the whole viewer: videos only, or else pictures. */
export function viewerLabel(items: readonly ViewerItem[]): string {
	return items.length > 0 && items.every((item) => item.kind !== "image")
		? "Video viewer"
		: "Image viewer";
}

/** The name of the row of slides. */
export function slidesLabel(items: readonly ViewerItem[]): string {
	return viewerLabel(items) === "Video viewer" ? "Videos" : "Images";
}

/** The name of the thumbnail for one item, such as "Show 2 of 5". */
export function thumbnailLabel(index: number, total: number): string {
	return `Show ${index + 1} of ${total}`;
}

/** A caption only when the author wrote one. */
export function captionOf(text: string | undefined): string | undefined {
	const trimmed = text?.trim();
	return trimmed ? trimmed : undefined;
}

/** The thumbnail of an item: its own small picture, its picture, or its still. */
export function thumbOf(item: ViewerItem): string | undefined {
	if (item.thumb) {
		return item.thumb;
	}
	return item.kind === "image" ? item.src : item.poster;
}

/**
 * The description a catalog screenshot carries: the entry's name alone for
 * one, then numbered for several.
 */
export function screenshotAlt(
	name: string,
	index: number,
	count: number
): string {
	return count === 1 ? name : `${name} screenshot ${index + 1}`;
}

/** A piece of media as the feed gives it. */
export interface FeedMedia {
	alt: string;
	height: number;
	kind?: "embed" | "image" | "video";
	poster?: string;
	url: string;
	width: number;
}

/** The id of the item at this place in a post's or a story's media list. */
export function feedItemId(index: number): string {
	return `media-${index}`;
}

/**
 * The viewer's items for a post or story. `described` carries each item's
 * description (with a fallback for a screen reader) and `written` the text
 * the author actually wrote, which alone becomes a caption. An embed whose
 * address is not a known player leaves the list.
 */
export function feedViewerItems(
	described: readonly FeedMedia[],
	written: readonly string[]
): ViewerItem[] {
	const items: ViewerItem[] = [];
	described.forEach((media, index) => {
		const base = {
			alt: media.alt,
			caption: captionOf(written[index]),
			height: media.height,
			id: feedItemId(index),
			poster: media.poster,
			width: media.width,
		};
		if (media.kind === "embed") {
			const embed = embedOf(media.url);
			if (embed) {
				items.push({
					...base,
					kind: "embed",
					poster: media.poster ?? embedPoster(embed),
					src: embedViewerUrl(embed),
				});
			}
			return;
		}
		items.push({
			...base,
			kind: media.kind === "video" ? "video" : "image",
			src: media.url,
		});
	});
	return items;
}

/** The viewer's items for the screenshots of a catalog entry. */
export function screenshotItems(
	urls: readonly string[],
	name: string,
	sizes: Readonly<Record<string, { height: number; width: number }>> = {}
): ViewerItem[] {
	return urls.map((url, index) => {
		const size = sizes[url] ?? FALLBACK_SIZE;
		return {
			alt: screenshotAlt(name, index, urls.length),
			height: size.height,
			id: url,
			kind: "image",
			src: url,
			width: size.width,
		};
	});
}
