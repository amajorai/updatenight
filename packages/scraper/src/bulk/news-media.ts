/**
 * Everything a news story shows from its source: the pictures of
 * news-image.ts together with the videos of the page. A video plays from the
 * source; its still is our own copy, so a story whose page has a video and no
 * picture gets that still as its picture.
 */
import type { NewsMedia } from "@updatenight/types/news";
import {
	downloadPicture,
	findNewsImage,
	type NewsImageDeps,
	type NewsImageInput,
	type NewsImageResult,
} from "./news-image.ts";
import { newsImageUpdate } from "./news-image-record.ts";
import { type ImageSize, looksLikeJunkImage } from "./news-image-rules.ts";
import { pictureKey, planNewsImage, storyBody } from "./news-image-sources.ts";
import {
	distinctVideos,
	pageVideos,
	pictureLinkedVideos,
	type SourceVideo,
} from "./page-media.ts";
import { storePicture } from "./store-picture.ts";

/**
 * A result of `findNewsImage` with the videos in its list. A skip carries a
 * list when the source has videos and no still of any of them could be kept.
 */
export type NewsMediaResult = NewsImageResult & { media?: NewsMedia[] };

/** A picture that is stored already: its source address and our copy. */
interface Still {
	image: string;
	origin: string;
	size: ImageSize;
}

interface StoredVideo {
	piece: NewsMedia;
	still?: Still;
}

type MediaDeps = Pick<NewsImageDeps, "fetchBytes" | "upload" | "videoShape">;

async function storeStill(
	posters: string[],
	name: string,
	deps: MediaDeps
): Promise<Still | undefined> {
	for (const origin of posters) {
		const ready = looksLikeJunkImage(origin)
			? "logo"
			: await downloadPicture(deps, origin);
		if (typeof ready !== "string") {
			const image = await storePicture(deps, name, ready);
			return { image, origin, size: ready.size };
		}
	}
	return;
}

/**
 * The media pieces of a source's videos, each with a copy of its still under
 * `<name>-v<n>`. A still that is stored already (`known`) is used again.
 */
export async function storeVideos(
	videos: SourceVideo[],
	name: string,
	deps: MediaDeps,
	known?: Still
): Promise<StoredVideo[]> {
	const stored: StoredVideo[] = [];
	for (const [index, video] of videos.entries()) {
		const same =
			known &&
			video.posters.some(
				(poster) => pictureKey(poster) === pictureKey(known.origin)
			);
		const still = same
			? known
			: await storeStill(video.posters, `${name}-v${index + 1}`, deps);
		// The file itself knows best: a page can draw a video in another shape,
		// and a still can have a shape of its own.
		const shape =
			video.kind === "video" ? await deps.videoShape?.(video.url) : undefined;
		const { height = still?.size.height, width = still?.size.width } =
			shape ?? video;
		stored.push({
			piece: {
				kind: video.kind,
				url: video.url,
				...(still ? { poster: still.image } : {}),
				...(width && height ? { height, width } : {}),
			},
			...(still ? { still } : {}),
		});
	}
	return stored;
}

function videosOf(page: { html: string; url: string }, github: boolean) {
	const videos = pageVideos(page.html, page.url);
	// The README on a repository page shows a video as a picture that opens it.
	return github
		? distinctVideos([
				...videos,
				...pictureLinkedVideos(storyBody(page.html) ?? "", page.url),
			])
		: videos;
}

/**
 * Finds the pictures and videos of one story and, unless `dryRun`, stores
 * copies of the pictures. The videos of a page come first, so the story opens
 * with one playing; `image` stays the picture that stands for the story.
 */
export async function findNewsMedia(
	item: NewsImageInput,
	deps: NewsImageDeps,
	options: { dryRun?: boolean } = {}
): Promise<NewsMediaResult> {
	// The page is read once: the pictures and the videos come from one copy.
	const read: { page?: { html: string; url: string } } = {};
	const result = await findNewsImage(
		item,
		{
			...deps,
			fetchHtml: async (url) => {
				const page = await deps.fetchHtml(url);
				read.page = page;
				return page;
			},
		},
		options
	);
	if (!read.page || options.dryRun || result.kind === "found") {
		return result;
	}
	const plan = planNewsImage(item.sourceUrl);
	const videos = videosOf(read.page, plan.kind === "page" && plan.github);
	if (videos.length === 0) {
		return result;
	}
	const name = `news/${String(item._id)}`;
	if (result.kind === "stored") {
		const stored = await storeVideos(videos, name, deps, result);
		const pieces = stored.map((video) => video.piece);
		// A still of a video is not shown a second time as a picture.
		const stills = new Set(pieces.map((piece) => piece.poster));
		return {
			...result,
			media: [
				...pieces,
				...result.media.filter((piece) => !stills.has(piece.url)),
			],
		};
	}
	// A picture that was refused as the site's default is no still either.
	const refused = result.origin ? pictureKey(result.origin) : undefined;
	const stored = await storeVideos(
		videos.map((video) => ({
			...video,
			posters: video.posters.filter((poster) => pictureKey(poster) !== refused),
		})),
		name,
		deps
	);
	const media = stored.map((video) => video.piece);
	const lead = stored.find((video) => video.still)?.still;
	return lead
		? { kind: "stored", ...lead, media, source: "article" }
		: { ...result, media };
}

/** The update that records a result, its videos and the time of the look. */
export function newsMediaUpdate(result: NewsMediaResult, now: Date) {
	const update = newsImageUpdate(result, now);
	const $set = { ...update.$set, mediaCheckedAt: now };
	if (result.kind === "skip" && result.media?.length) {
		const { media: _kept, ...$unset } = update.$unset;
		return { $set: { ...$set, media: result.media }, $unset };
	}
	return { $set, $unset: update.$unset };
}
