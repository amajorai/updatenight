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

/** At most this many pictures and videos are kept for one story. */
export const NEWS_MEDIA_MAX = 4;
/** A page gives at most this many candidates, so a long article stays cheap. */
export const PAGE_CANDIDATES_MAX = 8;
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

/**
 * The pictures inside the story's own text: the `<img>` tags of its
 * `<article>`, else of its `<main>`. A lazy loaded picture gives its
 * `data-src`; one drawn narrower than a story picture is left out.
 */
function articleImages(html: string, pageUrl: string): string[] {
	const body = ARTICLE_RE.exec(html)?.[1] ?? MAIN_RE.exec(html)?.[1];
	if (!body) {
		return [];
	}
	return (body.match(IMG_TAG_RE) ?? []).flatMap((tag) => {
		if (drawnSmall(tag)) {
			return [];
		}
		const raw = [attribute(tag, "data-src"), attribute(tag, "src")].find(
			(value) => value && !value.startsWith("data:")
		);
		return safeImageUrl(raw, pageUrl) ?? [];
	});
}

/**
 * The same picture file in another crop or size has the same address up to
 * its query, so a file named like a picture is known by its path alone.
 */
function pictureKey(value: string): string {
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

/** Only a social preview the owner uploaded; never the generated card. */
export function githubCandidates(html: string, pageUrl: string) {
	return pageImageCandidates(html, pageUrl)
		.filter((candidate) => {
			try {
				return new URL(candidate.url).hostname === GITHUB_CUSTOM_PREVIEW_HOST;
			} catch {
				return false;
			}
		})
		.slice(0, 1)
		.map((candidate) => ({ ...candidate, source: "github-card" as const }));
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
