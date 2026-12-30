/**
 * The database half of the news pictures: what is written on the news item,
 * and the check that the picture storage is configured.
 */
import type { NewsMedia } from "@updatenight/types/news";
import type { NewsImageResult } from "./news-image.ts";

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
