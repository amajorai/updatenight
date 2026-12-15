/**
 * The pictures of a news story: which candidates are real pictures and not a
 * logo or a site default, and copies in our storage. The first (lead) picture
 * is stored under `news/<news id>.<ext>`, the next ones under
 * `news/<news id>-<n>.<ext>`. Where the candidates come from is in
 * news-image-sources.ts. A story keeps at most `NEWS_MEDIA_MAX` pictures and
 * videos.
 */
import { createHash } from "node:crypto";
import type {
	NewsImageSkip,
	NewsImageSource,
	NewsMedia,
} from "@updatenight/types/news";
import { imageSize as readHeaderSize } from "./covers-rules.ts";
import {
	githubCandidates,
	type ImageCandidate,
	type ImagePlan,
	NEWS_IMAGE_MIN_WIDTH,
	NEWS_MEDIA_MAX,
	pageImageCandidates,
	planNewsImage,
	xPostCandidates,
} from "./news-image-sources.ts";

export const NEWS_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/**
 * A picture with more pixels than this is refused before it is decoded, so a
 * small file that declares a huge canvas cannot exhaust memory.
 */
export const NEWS_IMAGE_MAX_PIXELS = 40_000_000;
const PIXEL_LIMIT_RE = /maxPixels/i;
/** A picture used by this many stories or more is the site's default. */
export const SITE_DEFAULT_STORIES = 5;
const MIN_HEIGHT = 200;
const MIN_SQUARE_SIDE = 300;
/** A near square picture this small or smaller is an icon, not a story. */
const ICON_SQUARE_SIDE = 512;
const CONVERT_WIDTH = 1200;
const CONVERT_ABOVE_BYTES = 1_500_000;
const CONVERT_ABOVE_WIDTH = 2000;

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
const IMAGE_TYPE_RE = /^image\/(?!svg)[a-z0-9.+-]+(?:;|$)/i;
const JSON_TYPE_RE = /^application\/json(?:;|$)/i;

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
	const ratio = width / height;
	const nearSquare = ratio > 0.85 && ratio < 1.18;
	if (nearSquare && Math.min(width, height) < MIN_SQUARE_SIDE) {
		return "too-small";
	}
	if (nearSquare && Math.max(width, height) <= ICON_SQUARE_SIDE) {
		return "logo";
	}
	return;
}

// Bun 1.4 has an image codec built in. The bun-types of the lockfile do not
// describe it yet, so the few calls used here are declared locally.
interface BunImage {
	bytes: () => Promise<Uint8Array>;
	jpeg: (options?: { quality?: number }) => BunImage;
	metadata: () => Promise<{ format?: string; height: number; width: number }>;
	resize: (width: number, height?: number) => BunImage;
	webp: (options?: { quality?: number }) => BunImage;
}
type BunImageConstructor = new (
	input: Uint8Array,
	options?: { maxPixels?: number }
) => BunImage;

function bunImage(): BunImageConstructor {
	const ctor = (globalThis as { Bun?: { Image?: BunImageConstructor } }).Bun
		?.Image;
	if (!ctor) {
		throw new Error("Bun.Image is missing: run this on Bun 1.4 or later");
	}
	return ctor;
}

const FORMAT_TYPES: Record<string, { ext: string; type: string }> = {
	jpeg: { ext: "jpg", type: "image/jpeg" },
	jpg: { ext: "jpg", type: "image/jpeg" },
	png: { ext: "png", type: "image/png" },
	webp: { ext: "webp", type: "image/webp" },
	gif: { ext: "gif", type: "image/gif" },
	avif: { ext: "avif", type: "image/avif" },
};

export interface ReadyImage {
	bytes: Uint8Array;
	contentType: string;
	ext: string;
	size: ImageSize;
}

/**
 * Checks downloaded bytes are a picture of a usable size and turns a very
 * large one into a 1200 px wide webp. Answers a skip reason otherwise.
 * The pixel count is checked from the header before any full decode: first
 * by our own header reader, then by Bun.Image's own limit and its metadata.
 */
export async function prepareImage(
	bytes: Uint8Array
): Promise<ReadyImage | NewsImageSkip> {
	const declared = readHeaderSize(bytes);
	if (declared && declared.width * declared.height > NEWS_IMAGE_MAX_PIXELS) {
		return "too-large";
	}
	const ImageCtor = bunImage();
	const limits = { maxPixels: NEWS_IMAGE_MAX_PIXELS };
	let meta: { format?: string; height: number; width: number };
	try {
		meta = await new ImageCtor(bytes, limits).metadata();
	} catch (error) {
		return PIXEL_LIMIT_RE.test(String(error)) ? "too-large" : "not-image";
	}
	const format = FORMAT_TYPES[(meta.format ?? "").toLowerCase()];
	if (!(format && meta.width > 0 && meta.height > 0)) {
		return "not-image";
	}
	const problem = sizeProblem(meta);
	if (problem) {
		return problem;
	}
	if (
		bytes.byteLength <= CONVERT_ABOVE_BYTES &&
		meta.width <= CONVERT_ABOVE_WIDTH
	) {
		return {
			bytes,
			contentType: format.type,
			ext: format.ext,
			size: { width: meta.width, height: meta.height },
		};
	}
	try {
		const converted = await new ImageCtor(bytes, limits)
			.resize(Math.min(CONVERT_WIDTH, meta.width))
			.webp({ quality: 82 })
			.bytes();
		const size = await new ImageCtor(converted).metadata();
		return {
			bytes: converted,
			contentType: "image/webp",
			ext: "webp",
			size: { width: size.width, height: size.height },
		};
	} catch {
		return "not-image";
	}
}

export interface NewsImageDeps {
	/** How many other stories already took a picture from this address. */
	countOrigin: (origin: string, newsId: string) => Promise<number>;
	fetchBytes: (
		url: string,
		options: { accept: string; contentType: RegExp; maxBytes: number }
	) => Promise<{ bytes: Uint8Array; contentType: string; url: string }>;
	fetchHtml: (url: string) => Promise<{ html: string; url: string }>;
	/** Takes the picture away from every story that used this address. */
	markSiteDefault: (origin: string) => Promise<void>;
	/** Stores the bytes and answers the public https URL of the copy. */
	upload: (
		bytes: Uint8Array,
		key: string,
		contentType: string
	) => Promise<string | null>;
}

export interface NewsImageInput {
	_id: unknown;
	sourceUrl: string;
}

export type NewsImageResult =
	| {
			kind: "stored";
			/** The lead picture, also the first piece of `media`. */
			image: string;
			/** Every stored picture and video, the lead first. */
			media: NewsMedia[];
			origin: string;
			size: ImageSize;
			source: NewsImageSource;
	  }
	| {
			kind: "found";
			origin: string;
			size: ImageSize;
			source: NewsImageSource;
	  }
	| { kind: "skip"; origin?: string; reason: NewsImageSkip };

const IMAGE_ACCEPT = "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8";

async function candidatesOf(
	plan: ImagePlan,
	deps: NewsImageDeps,
	sourceUrl: string
): Promise<ImageCandidate[] | NewsImageSkip> {
	if (plan.kind === "none") {
		return plan.reason;
	}
	if (plan.kind === "candidates") {
		return plan.candidates;
	}
	if (plan.kind === "x-post") {
		let answer: unknown;
		try {
			const json = await deps.fetchBytes(
				`https://api.fxtwitter.com/status/${plan.id}`,
				{
					accept: "application/json",
					contentType: JSON_TYPE_RE,
					maxBytes: 1_000_000,
				}
			);
			answer = JSON.parse(new TextDecoder().decode(json.bytes));
		} catch {
			return "fetch-failed";
		}
		const candidates = xPostCandidates(answer);
		return candidates.length > 0 ? candidates : "x-post-without-media";
	}
	let page: { html: string; url: string };
	try {
		page = await deps.fetchHtml(sourceUrl);
	} catch {
		return "fetch-failed";
	}
	const candidates = plan.github
		? githubCandidates(page.html, page.url)
		: pageImageCandidates(page.html, page.url);
	return candidates.length > 0 ? candidates : "no-image";
}

/**
 * A near square picture in the article text is mostly a person's portrait
 * (the author, a quoted person), not a picture of the story, so it is left
 * out. A near square og picture is still kept: the site chose it.
 */
function looksLikePortrait(ready: ReadyImage | NewsImageSkip): boolean {
	if (typeof ready === "string") {
		return false;
	}
	const ratio = ready.size.width / ready.size.height;
	return ratio > 0.85 && ratio < 1.18;
}

async function checkCandidate(
	candidate: ImageCandidate,
	item: NewsImageInput,
	deps: NewsImageDeps,
	{ lead }: { lead: boolean }
): Promise<ReadyImage | NewsImageSkip> {
	const newsId = String(item._id);
	if (looksLikeJunkImage(candidate.url)) {
		return "logo";
	}
	// The YouTube and x.com pictures belong to one video or post each.
	if (
		candidate.source !== "youtube" &&
		candidate.source !== "x-post" &&
		looksLikeSiteCard(candidate.url, item.sourceUrl)
	) {
		return "site-default";
	}
	// Only the lead picture is counted across stories (`imageOrigin`).
	if (lead && candidate.source !== "youtube" && candidate.source !== "x-post") {
		const others = await deps.countOrigin(candidate.url, newsId);
		if (others + 1 >= SITE_DEFAULT_STORIES) {
			await deps.markSiteDefault(candidate.url);
			return "site-default";
		}
	}
	let downloaded: { bytes: Uint8Array; contentType: string };
	try {
		downloaded = await deps.fetchBytes(candidate.url, {
			accept: IMAGE_ACCEPT,
			contentType: IMAGE_TYPE_RE,
			maxBytes: NEWS_IMAGE_MAX_BYTES,
		});
	} catch (error) {
		if ((error as { name?: unknown })?.name === "TooLargeError") {
			return "too-large";
		}
		if ((error as { code?: unknown })?.code === "content-type") {
			return "not-image";
		}
		return "fetch-failed";
	}
	const ready = await prepareImage(downloaded.bytes);
	return candidate.source === "article" && looksLikePortrait(ready)
		? "logo"
		: ready;
}

/**
 * How many pictures a story of this plan keeps. A YouTube video and a GitHub
 * repository have one; the web plays the video from its address.
 */
function mediaLimit(plan: ImagePlan): number {
	if (plan.kind === "x-post" || (plan.kind === "page" && !plan.github)) {
		return NEWS_MEDIA_MAX;
	}
	return 1;
}

/**
 * Stores one picture of a story, the lead under `news/<id>.<ext>` and the
 * next ones under `news/<id>-<n>.<ext>`, and answers its media piece: the
 * picture, or the video it is the thumbnail of with the copy as its poster.
 */
async function storePiece(
	item: NewsImageInput,
	deps: NewsImageDeps,
	candidate: ImageCandidate,
	ready: ReadyImage,
	index: number
): Promise<NewsMedia> {
	const id = String(item._id);
	const key =
		index === 0
			? `news/${id}.${ready.ext}`
			: `news/${id}-${index + 1}.${ready.ext}`;
	const stored = await deps.upload(ready.bytes, key, ready.contentType);
	if (!stored?.startsWith("https://")) {
		throw new Error(
			"Image storage is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and an https R2_PUBLIC_URL"
		);
	}
	const size = { width: ready.size.width, height: ready.size.height };
	return candidate.video
		? { kind: "video", url: candidate.video, poster: stored, ...size }
		: { kind: "image", url: stored, ...size };
}

/**
 * Finds the pictures of one story and, unless `dryRun`, stores copies: the
 * lead and up to `NEWS_MEDIA_MAX - 1` more, each a different picture (by its
 * bytes). A dry run stops at the lead. Never throws for a missing or bad
 * picture; an upload failure throws.
 */
export async function findNewsImage(
	item: NewsImageInput,
	deps: NewsImageDeps,
	{ dryRun = false }: { dryRun?: boolean } = {}
): Promise<NewsImageResult> {
	const plan = planNewsImage(item.sourceUrl);
	const found = await candidatesOf(plan, deps, item.sourceUrl);
	if (typeof found === "string") {
		return { kind: "skip", reason: found };
	}
	const limit = mediaLimit(plan);
	const media: NewsMedia[] = [];
	const seenBytes = new Set<string>();
	let lead:
		| {
				image: string;
				origin: string;
				size: ImageSize;
				source: NewsImageSource;
		  }
		| undefined;
	let firstSkip: { origin: string; reason: NewsImageSkip } | undefined;
	for (const candidate of found) {
		if (media.length >= limit) {
			break;
		}
		const ready = await checkCandidate(candidate, item, deps, {
			lead: !lead,
		});
		if (typeof ready === "string") {
			if (!lead) {
				firstSkip ??= { origin: candidate.url, reason: ready };
			}
			continue;
		}
		const hash = createHash("sha256").update(ready.bytes).digest("hex");
		if (seenBytes.has(hash)) {
			continue;
		}
		seenBytes.add(hash);
		if (dryRun) {
			return {
				kind: "found",
				origin: candidate.url,
				size: ready.size,
				source: candidate.source,
			};
		}
		const piece = await storePiece(item, deps, candidate, ready, media.length);
		media.push(piece);
		const stored = piece.poster ?? piece.url;
		lead ??= {
			image: stored,
			origin: candidate.url,
			size: ready.size,
			source: candidate.source,
		};
	}
	if (lead) {
		return { kind: "stored", ...lead, media };
	}
	return { kind: "skip", ...(firstSkip ?? { reason: "no-image" }) };
}

/**
 * Whether the story needs its `media` list: more than one piece, or a video
 * that only the list can carry. One plain picture stays in `image` alone.
 */
function needsMediaList(media: NewsMedia[]): boolean {
	return media.length > 1 || media.some((piece) => piece.kind !== "image");
}

// biome-ignore lint/suspicious/noExplicitAny: mongoose model loaded lazily
type NewsModel = any;

/** The database half of the deps: origin counts and site defaults. */
export function newsImageStore(News: NewsModel) {
	return {
		countOrigin: (origin: string, newsId: string): Promise<number> =>
			News.countDocuments({ imageOrigin: origin, _id: { $ne: newsId } }),
		markSiteDefault: async (origin: string): Promise<void> => {
			await News.updateMany(
				{ imageOrigin: origin, image: { $exists: true } },
				{
					$set: { imageSkip: "site-default" },
					$unset: { image: "", imageSource: "", media: "" },
				}
			);
		},
	};
}

/** The update that records a result on the news item. */
export function newsImageUpdate(result: NewsImageResult, now: Date) {
	if (result.kind === "stored") {
		const list = needsMediaList(result.media);
		return {
			$set: {
				image: result.image,
				imageSource: result.source,
				imageOrigin: result.origin,
				imageCheckedAt: now,
				...(list ? { media: result.media } : {}),
			},
			$unset: { imageSkip: "", ...(list ? {} : { media: "" }) },
		};
	}
	const reason = result.kind === "skip" ? result.reason : "no-image";
	return {
		$set: {
			imageSkip: reason,
			imageCheckedAt: now,
			...(result.origin ? { imageOrigin: result.origin } : {}),
		},
		$unset: {
			image: "",
			imageSource: "",
			media: "",
			...(result.origin ? {} : { imageOrigin: "" }),
		},
	};
}

/** Throws a clear error when the image storage is not configured. */
export function assertImageStorage(env: Record<string, string | undefined>) {
	const missing = [
		"R2_ACCOUNT_ID",
		"R2_ACCESS_KEY_ID",
		"R2_SECRET_ACCESS_KEY",
		"R2_BUCKET",
		"R2_PUBLIC_URL",
	].filter((key) => !env[key]);
	if (missing.length > 0) {
		throw new Error(
			`Image storage is not configured: ${missing.join(", ")} missing. News pictures are stored in R2 only.`
		);
	}
	if (!env.R2_PUBLIC_URL?.startsWith("https://")) {
		throw new Error(
			"Image storage is not configured: R2_PUBLIC_URL must be https"
		);
	}
}

/** Real deps: the guarded fetches, the R2 upload helper and the News model. */
export async function loadNewsImageDeps(): Promise<NewsImageDeps> {
	const { env } = await import("@updatenight/env/server");
	assertImageStorage(env as Record<string, string | undefined>);
	const { uploadToR2 } = await import("@updatenight/ai");
	const { News } = await import("@updatenight/db");
	const { fetchPublicHtml } = await import("../component-libraries.ts");
	const { fetchPublicBytes } = await import("./news-image-fetch.ts");
	return {
		fetchHtml: fetchPublicHtml,
		fetchBytes: fetchPublicBytes,
		upload: uploadToR2,
		...newsImageStore(News),
	};
}
