/**
 * The pictures of a news story: the candidates that are real pictures, and
 * copies in our storage. The first (lead) picture is stored under
 * `news/<news id>.<ext>`, the next ones under `news/<news id>-<n>.<ext>`.
 * Where the candidates come from is in news-image-sources.ts, which of them
 * are a logo or a site default in news-image-rules.ts; the videos of a page
 * are added by news-media.ts.
 */
import { createHash } from "node:crypto";
import type {
	NewsImageSkip,
	NewsImageSource,
	NewsMedia,
} from "@updatenight/types/news";
import { prepareImage, type ReadyImage } from "./news-image-prepare.ts";
import { assertImageStorage, newsImageStore } from "./news-image-record.ts";
import {
	type ImageSize,
	isNearSquare,
	looksLikeJunkImage,
	looksLikeSiteCard,
} from "./news-image-rules.ts";
import {
	githubCandidates,
	type ImageCandidate,
	type ImagePlan,
	NEWS_MEDIA_MAX,
	pageImageCandidates,
	planNewsImage,
	xPostCandidates,
} from "./news-image-sources.ts";
import { storePicture } from "./store-picture.ts";
import type { VideoShape } from "./video-shape.ts";

export const NEWS_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** A picture used by this many stories or more is the site's default. */
export const SITE_DEFAULT_STORIES = 5;

const IMAGE_TYPE_RE = /^image\/(?!svg)[a-z0-9.+-]+(?:;|$)/i;
const JSON_TYPE_RE = /^application\/json(?:;|$)/i;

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
	/** The size of a video, read from the start of its file. */
	videoShape?: (url: string) => Promise<VideoShape | undefined>;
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

/** Downloads one picture and checks it, or says why it is no use. */
export async function downloadPicture(
	deps: Pick<NewsImageDeps, "fetchBytes">,
	url: string
): Promise<ReadyImage | NewsImageSkip> {
	let downloaded: { bytes: Uint8Array };
	try {
		downloaded = await deps.fetchBytes(url, {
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
	return await prepareImage(downloaded.bytes);
}

/**
 * A near square picture in the article text is mostly a person's portrait
 * (the author, a quoted person), not a picture of the story, so it is left
 * out. A near square og picture is still kept: the site chose it.
 */
export function looksLikePortrait(ready: ReadyImage | NewsImageSkip): boolean {
	return typeof ready !== "string" && isNearSquare(ready.size);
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
	const ready = await downloadPicture(deps, candidate.url);
	return candidate.source === "article" && looksLikePortrait(ready)
		? "logo"
		: ready;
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
	const suffix = index === 0 ? "" : `-${index + 1}`;
	const name = `news/${String(item._id)}${suffix}`;
	const stored = await storePicture(deps, name, ready);
	const size = { width: ready.size.width, height: ready.size.height };
	return candidate.video
		? { kind: "video", url: candidate.video, poster: stored, ...size }
		: { kind: "image", url: stored, ...size };
}

/**
 * Finds the pictures of one story and, unless `dryRun`, stores copies, each
 * a different picture (by its bytes). A dry run stops at the lead. Never
 * throws for a missing or bad picture; an upload failure throws.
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
	// The thumbnails of a YouTube video are one and the same picture.
	const limit = plan.kind === "candidates" ? 1 : NEWS_MEDIA_MAX;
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

/** Real deps: the guarded fetches, the R2 upload helper and the News model. */
export async function loadNewsImageDeps(): Promise<NewsImageDeps> {
	const { env } = await import("@updatenight/env/server");
	assertImageStorage(env as Record<string, string | undefined>);
	const { uploadToR2 } = await import("@updatenight/ai");
	const { News } = await import("@updatenight/db");
	const { fetchPublicHtml } = await import("../component-libraries.ts");
	const { fetchPublicBytes, fetchVideoShape } = await import(
		"./news-image-fetch.ts"
	);
	return {
		fetchHtml: fetchPublicHtml,
		fetchBytes: fetchPublicBytes,
		upload: uploadToR2,
		videoShape: fetchVideoShape,
		...newsImageStore(News),
	};
}
