/**
 * Which pictures are no story pictures: logos, icons and site defaults by
 * their address, and pictures of an unusable size.
 */
import type { NewsImageSkip } from "@updatenight/types/news";
import { NEWS_IMAGE_MIN_WIDTH } from "./news-image-sources.ts";

/**
 * A picture with more pixels than this is refused before it is decoded, so a
 * small file that declares a huge canvas cannot exhaust memory.
 */
export const NEWS_IMAGE_MAX_PIXELS = 40_000_000;
const MIN_HEIGHT = 200;
const MIN_SQUARE_SIDE = 300;
/** A near square picture this small or smaller is an icon, not a story. */
const ICON_SQUARE_SIDE = 512;

const FILE_JUNK_RE =
	/(?:^|[^a-z])(?:logo|logos|icon|icons|favicon|avatar|avatars|default|placeholder|sprite|sprites)(?:[^a-z]|$)/i;
const DIRECTORY_JUNK_RE =
	/(?:^|[^a-z])(?:logo|logos|icon|icons|favicon|favicons|avatar|avatars|sprite|sprites|profile_images)(?:[^a-z]|$)/i;
const SVG_RE = /\.svg$/i;
// A card file right at the root of a site, like /og.png or /social-card.jpg.
const ROOT_CARD_RE =
	/^\/(?:og|og-image|og_image|ogimage|opengraph|opengraph-image|social|social-card|social-image|share|share-image|card|twitter|twitter-card|twitter-image|meta|meta-image|preview|banner|cover)(?:[-_.][\w-]*)?\.(?:png|jpe?g|webp|gif|avif)$/i;
const LEADING_WWW_RE = /^www\./;
const TRAILING_SLASHES_RE = /\/+$/;

/** A name or type that marks a logo, icon, avatar or generic default. */
export function looksLikeJunkImage(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return true;
	}
	let path = url.pathname;
	try {
		path = decodeURIComponent(path);
	} catch {
		// Keep the raw path when it is not valid percent encoding.
	}
	const parts = path.split("/").filter(Boolean);
	const file = parts.pop() ?? "";
	if (SVG_RE.test(file)) {
		return true;
	}
	if (FILE_JUNK_RE.test(file)) {
		return true;
	}
	return parts.some((part) => DIRECTORY_JUNK_RE.test(part));
}

/**
 * A card file at the root of the story's own site, such as /og.png, given
 * for a page below the root: the same card for every page of the site.
 * A story about the site's home page keeps it.
 */
export function looksLikeSiteCard(imageUrl: string, pageUrl: string): boolean {
	try {
		const image = new URL(imageUrl);
		const page = new URL(pageUrl);
		const site = (host: string) =>
			host.toLowerCase().replace(LEADING_WWW_RE, "");
		return (
			site(image.hostname) === site(page.hostname) &&
			page.pathname.replace(TRAILING_SLASHES_RE, "") !== "" &&
			ROOT_CARD_RE.test(image.pathname)
		);
	} catch {
		return false;
	}
}

export interface ImageSize {
	height: number;
	width: number;
}

export function isNearSquare({ width, height }: ImageSize): boolean {
	const ratio = width / height;
	return ratio > 0.85 && ratio < 1.18;
}

/** Why a picture of this size is no story picture, or undefined. */
export function sizeProblem({
	width,
	height,
}: ImageSize): NewsImageSkip | undefined {
	if (width * height > NEWS_IMAGE_MAX_PIXELS) {
		return "too-large";
	}
	if (width < NEWS_IMAGE_MIN_WIDTH || height < MIN_HEIGHT) {
		return "too-small";
	}
	const nearSquare = isNearSquare({ width, height });
	if (nearSquare && Math.min(width, height) < MIN_SQUARE_SIDE) {
		return "too-small";
	}
	if (nearSquare && Math.max(width, height) <= ICON_SQUARE_SIDE) {
		return "logo";
	}
	return;
}
