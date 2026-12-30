import type { PostAttachment } from "@updatenight/types";

import { SITE_URL } from "./site";

/** The shape of a photo whose size is not known. */
const FALLBACK_RATIO = 16 / 9;
/** The tallest box a photo is drawn in, 4:5 portrait, as on the web. */
const TALLEST_RATIO = 4 / 5;

/**
 * The box of a post's only photo: its own shape over the full width. A taller
 * one than 4:5 is drawn narrower, so that it never fills the whole screen.
 */
export function photoBox({
	height,
	width,
}: Pick<PostAttachment, "height" | "width">): {
	aspectRatio: number;
	width: `${number}%`;
} {
	const aspectRatio = width > 0 && height > 0 ? width / height : FALLBACK_RATIO;
	const share = Math.min(1, aspectRatio / TALLEST_RATIO);
	return { aspectRatio, width: `${Math.round(share * 100)}%` };
}

/**
 * How two to four photos share their box: two halves, one large and two
 * small beside it, or two rows of two.
 */
export function photoGroups<T>(photos: readonly T[]): {
	groups: T[][];
	stacked: boolean;
} {
	const half = photos.length > 3 ? 2 : 1;
	return {
		groups: [photos.slice(0, half), photos.slice(half)],
		stacked: photos.length > 3,
	};
}

/** What a photo shows: the author's own words, else which photo it is. */
export function photoAlt(
	alt: string,
	index: number,
	count: number,
	author: string,
): string {
	return alt.trim() || `Photo ${index + 1} of ${count} from ${author}`;
}

/** The page of an article. The app has no reader for it, so the web opens. */
export function articlePath(id: string): string {
	return `/articles/${id}`;
}

export function articleUrl(id: string): string {
	return `${SITE_URL}${articlePath(id)}`;
}
