/**
 * Where the pictures of a news story are looked for, read from its URL and
 * its page: every `og:image`, then `twitter:image`, then the pictures inside
 * the story's `<article>` (or `<main>`); the photos and videos of an x.com
 * post through the public fxtwitter API; a YouTube video's thumbnail; a
 * GitHub repository's own social preview. news-image.ts checks and stores
 * them.
 */
import type { NewsImageSkip, NewsImageSource } from "@updatenight/types/news";
import { attribute, readPageMeta, safeImageUrl } from "./page-text.ts";

/**
 * Every picture and video of a source is kept. This bound only stops a page
 * with hundreds of pictures from filling the storage.
 */
export const NEWS_MEDIA_MAX = 24;
/** How many pictures of one page are looked at, for the same reason. */
export const PAGE_CANDIDATES_MAX = 40;
/** A picture narrower than this is no story picture. */
export const NEWS_IMAGE_MIN_WIDTH = 400;

const META_TAG_RE = /<meta\b[^>]*>/gi;
const OG_IMAGE_TAG_RE = /\bog:image(?::url|:secure_url)?["'\s>]/i;
const TWITTER_IMAGE_TAG_RE = /\btwitter:image(?::src)?["'\s>]/i;
const X_HOST_RE = /^(?:www\.|mobile\.)?(?:x|twitter)\.com$/i;
const X_STATUS_RE = /^\/(?:[^/]+|i\/web)\/status(?:es)?\/(\d{1,25})(?:\/|$)/;
const YOUTUBE_HOST_RE = /^(?:www\.|m\.|music\.)?youtube\.com$/i;
const YOUTUBE_PATH_RE = /^\/(?:shorts|live|embed)\/([\w-]{11})(?:[/?]|$)/;
const YOUTUBE_ID_RE = /^[\w-]{11}$/;
const GITHUB_REPO_RE = /^\/[\w.-]+\/[\w.-]+(?:\/|$)/;
const GITHUB_CUSTOM_PREVIEW_HOST = "repository-images.githubusercontent.com";
const ARTICLE_RE = /<article\b[^>]*>([\s\S]*?)<\/article>/i;
const MAIN_RE = /<main\b[^>]*>([\s\S]*?)<\/main>/i;
const IMG_TAG_RE = /<img\b[^>]*>/gi;
// The sizes of a srcset are parted by a comma and a space; a comma inside an
// address has no space after it.
const SRCSET_PARTS_RE = /,\s+/;
const SPACES_RE = /\s+/;
const PIXEL_SIZES_RE = /^\s*(\d+)px\s*$/i;
const IMAGE_FILE_RE = /\.(?:png|jpe?g|webp|gif|avif)$/i;

export interface ImageCandidate {
	source: NewsImageSource;
	url: string;
	/** For a video thumbnail: the video file the thumbnail stands for. */
	video?: string;
}

/** Where to look for a story's picture, read from its URL alone. */
export type ImagePlan =
	| { kind: "candidates"; candidates: ImageCandidate[] }
	| { kind: "x-post"; id: string }
	| { kind: "page"; github: boolean }
	| { kind: "none"; reason: NewsImageSkip };

function hostOf(url: URL): string {
	return url.hostname.toLowerCase();
}

export function youtubeVideoId(value: string): string | undefined {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return;
	}
	const host = hostOf(url);
	if (host === "youtu.be") {
		const id = url.pathname.slice(1).split("/")[0] ?? "";
		return YOUTUBE_ID_RE.test(id) ? id : undefined;
	}
	if (!YOUTUBE_HOST_RE.test(host)) {
		return;
	}
	if (url.pathname === "/watch") {
		const id = url.searchParams.get("v") ?? "";
		return YOUTUBE_ID_RE.test(id) ? id : undefined;
	}
	return YOUTUBE_PATH_RE.exec(url.pathname)?.[1];
}

export function xPostId(value: string): string | undefined {
	try {
		const url = new URL(value);
		return X_HOST_RE.test(hostOf(url))
			? X_STATUS_RE.exec(url.pathname)?.[1]
			: undefined;
	} catch {
		return;
	}
}

export function planNewsImage(sourceUrl: string): ImagePlan {
	let url: URL;
	try {
		url = new URL(sourceUrl);
	} catch {
		return { kind: "none", reason: "no-image" };
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return { kind: "none", reason: "no-image" };
	}
	const video = youtubeVideoId(sourceUrl);
	if (video) {
		return {
			kind: "candidates",
			candidates: ["maxresdefault", "hqdefault"].map((name) => ({
				source: "youtube",
				url: `https://i.ytimg.com/vi/${video}/${name}.jpg`,
			})),
		};
	}
	const host = hostOf(url);
	if (X_HOST_RE.test(host)) {
		const id = xPostId(sourceUrl);
		// A profile or search page needs a login and has no story picture.
		return id
			? { kind: "x-post", id }
			: { kind: "none", reason: "x-post-without-media" };
	}
	if (host === "github.com" || host === "www.github.com") {
		return GITHUB_REPO_RE.test(url.pathname)
			? { kind: "page", github: true }
			: { kind: "none", reason: "no-image" };
	}
	return { kind: "page", github: false };
}

function metaImages(html: string, pageUrl: string, pattern: RegExp) {
	return (html.match(META_TAG_RE) ?? [])
		.filter((tag) => pattern.test(tag))
		.flatMap((tag) => readPageMeta(tag, pageUrl).image ?? []);
}

/**
 * Whether an `<img>` is drawn narrower than a story picture: its `width`, or
 * a plain pixel `sizes` such as an author's 125px portrait in the byline.
 */
function drawnSmall(tag: string): boolean {
	const width = Number(attribute(tag, "width"));
	const sizes = PIXEL_SIZES_RE.exec(attribute(tag, "sizes") ?? "")?.[1];
	return [width, Number(sizes)].some(
		(value) => value > 0 && value < NEWS_IMAGE_MIN_WIDTH
	);
}

/** The story's own part of its page: its `<article>`, else its `<main>`. */
export function storyBody(html: string): string | undefined {
	return ARTICLE_RE.exec(html)?.[1] ?? MAIN_RE.exec(html)?.[1];
}

/** The widest address of a `srcset`, for a picture without a plain address. */
function widestOfSrcset(value: string | undefined): string | undefined {
	let widest: { size: number; url: string } | undefined;
	for (const part of (value ?? "").split(SRCSET_PARTS_RE)) {
		const [url = "", descriptor = ""] = part.trim().split(SPACES_RE);
		const size = Number.parseFloat(descriptor) || 1;
		if (url && !url.startsWith("data:") && size > (widest?.size ?? 0)) {
			widest = { size, url };
		}
	}
	return widest?.url;
}

/**
 * The pictures inside the story's own text. A lazy loaded picture gives its
 * `data-src`, or the widest of its `srcset`; one drawn narrower than a story
 * picture is left out.
 */
function articleImages(html: string, pageUrl: string): string[] {
	const body = storyBody(html);
	if (!body) {
		return [];
	}
	return (body.match(IMG_TAG_RE) ?? []).flatMap((tag) => {
		if (drawnSmall(tag)) {
			return [];
		}
		const raw =
			[attribute(tag, "data-src"), attribute(tag, "src")].find(
				(value) => value && !value.startsWith("data:")
			) ?? widestOfSrcset(attribute(tag, "srcset"));
		return safeImageUrl(raw, pageUrl) ?? [];
	});
}

/**
 * The same picture file in another crop or size has the same address up to
 * its query, so a file named like a picture is known by its path alone.
 */
export function pictureKey(value: string): string {
	try {
		const url = new URL(value);
		return IMAGE_FILE_RE.test(url.pathname)
			? `${url.host}${url.pathname}`
			: url.href;
	} catch {
		return value;
	}
}

/**
 * The page's `og:image` tags, then its `twitter:image`, then the pictures in
 * its article, read with `readPageMeta` and `safeImageUrl`, so relative and
 * non-https values are handled the same way as everywhere else in the
 * pipeline. Each address comes once, `PAGE_CANDIDATES_MAX` at most.
 */
export function pageImageCandidates(
	html: string,
	pageUrl: string
): ImageCandidate[] {
	const listed: ImageCandidate[] = [
		...metaImages(html, pageUrl, OG_IMAGE_TAG_RE).map((url) => ({
			source: "og" as const,
			url,
		})),
		...metaImages(html, pageUrl, TWITTER_IMAGE_TAG_RE).map((url) => ({
			source: "twitter" as const,
			url,
		})),
		...articleImages(html, pageUrl).map((url) => ({
			source: "article" as const,
			url,
		})),
	];
	const seen = new Set<string>();
	return listed
		.filter((candidate) => {
			const key = pictureKey(candidate.url);
			if (seen.has(key)) {
				return false;
			}
			seen.add(key);
			return true;
		})
		.slice(0, PAGE_CANDIDATES_MAX);
}

/**
 * A social preview the owner uploaded, never the generated card, and then
 * the pictures of the README on the page.
 */
export function githubCandidates(
	html: string,
	pageUrl: string
): ImageCandidate[] {
	const found = pageImageCandidates(html, pageUrl);
	const preview = found.find((candidate) => {
		try {
			return new URL(candidate.url).hostname === GITHUB_CUSTOM_PREVIEW_HOST;
		} catch {
			return false;
		}
	});
	return [
		...(preview ? [{ ...preview, source: "github-card" as const }] : []),
		...found.filter((candidate) => candidate.source === "article"),
	];
}

interface FxMedia {
	thumbnail_url?: unknown;
	type?: unknown;
	url?: unknown;
}

function httpsString(value: unknown): string | undefined {
	if (typeof value !== "string" || value.length > 2048) {
		return;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.href : undefined;
	} catch {
		return;
	}
}

/**
 * The photos and video thumbnails attached to a post, from the fxtwitter
 * answer; a thumbnail carries its video file. The author's avatar and
 * banner are never read.
 */
export function xPostCandidates(answer: unknown): ImageCandidate[] {
	const tweet = (answer as { tweet?: { media?: Record<string, unknown> } })
		?.tweet;
	const media = tweet?.media;
	if (!media || typeof media !== "object") {
		return [];
	}
	const found: ImageCandidate[] = [];
	const seen = new Set<string>();
	const add = (url: string | undefined, video?: string) => {
		if (!url || seen.has(url)) {
			return;
		}
		seen.add(url);
		found.push({ source: "x-post", url, ...(video ? { video } : {}) });
	};
	const photos = Array.isArray(media.photos) ? (media.photos as FxMedia[]) : [];
	const videos = Array.isArray(media.videos) ? (media.videos as FxMedia[]) : [];
	for (const photo of photos) {
		add(httpsString(photo?.url));
	}
	for (const video of videos) {
		add(httpsString(video?.thumbnail_url), httpsString(video?.url));
	}
	return found.slice(0, NEWS_MEDIA_MAX);
}
