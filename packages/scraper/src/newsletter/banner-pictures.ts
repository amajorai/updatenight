/**
 * The pictures of a banner. Their addresses come from other sites, so every
 * one is read through the guarded fetch (public https hosts, 5 MB), its
 * pixels are counted before it is opened, and it is written again as a small
 * WebP: what is drawn is never the file a site sent. Only drawn pictures are
 * used: a stock photo on a story says nothing about it. A picture that is
 * slow, broken or a photo is left out and never fails the banner.
 */
import { createHash } from "node:crypto";
import { type FetchedImage, fetchPublicImage } from "../bulk/guarded-fetch.ts";
import { bunImage } from "../bulk/news-image-prepare.ts";
import { NEWS_IMAGE_MAX_PIXELS } from "../bulk/news-image-rules.ts";
import type { BannerChoice } from "./banner-choice.ts";
import { hasClearCorners, isDrawn, KIND_WIDTHS } from "./picture-kind.ts";

/** How long the banner waits for one picture, redirects and all. */
const PICTURE_WAIT_MS = 10_000;
const WIDTHS = { logo: 320, picture: 960 } as const;
const QUALITY = 92;
const MAX_LOGOS = 5;
const MIN_LOGO_WIDTH = 48;
const MIN_PICTURE_WIDTH = 320;
/** Width over height: a strip or a tower says nothing at this size. */
const MIN_SHAPE = 1;
const MAX_SHAPE = 2.4;
/**
 * A picture of one colour packs to almost nothing. The first frame of a
 * moving picture is often that: an empty window.
 */
const MIN_BYTES_PER_PIXEL = 0.018;

export type FetchBannerImage = (url: string) => Promise<FetchedImage>;
type Use = keyof typeof WIDTHS;

export interface LoadedPicture {
	/** It fills its own corners, so it needs no paper around it. */
	full: boolean;
	src: string;
}

export interface BannerPictures {
	/** The one of the top story first. Empty when that one is of no use. */
	pictures: string[];
	tiles: { full: boolean; logo: string; name: string }[];
}

async function within<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error("too slow")), ms);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

function isUsableSize(size: { height: number; width: number }, use: Use) {
	const { height, width } = size;
	if (!(width > 0 && height > 0) || width * height > NEWS_IMAGE_MAX_PIXELS) {
		return false;
	}
	if (use === "logo") {
		return width >= MIN_LOGO_WIDTH;
	}
	const shape = width / height;
	return width >= MIN_PICTURE_WIDTH && shape >= MIN_SHAPE && shape <= MAX_SHAPE;
}

/** The picture ready to draw, or undefined when it is of no use. */
export async function bannerPicture(
	url: string,
	use: Use,
	fetchImage: FetchBannerImage = fetchPublicImage,
	waitMs = PICTURE_WAIT_MS
): Promise<LoadedPicture | undefined> {
	try {
		const { bytes: sent } = await within(fetchImage(url), waitMs);
		const Image = bunImage();
		const open = () => new Image(sent, { maxPixels: NEWS_IMAGE_MAX_PIXELS });
		const size = await open().metadata();
		if (!isUsableSize(size, use)) {
			return;
		}
		const sample = await open().resize(KIND_WIDTHS[use]).png().bytes();
		if (!isDrawn(sample, use)) {
			return;
		}
		const width = Math.min(WIDTHS[use], size.width);
		const bytes = await open().resize(width).webp({ quality: QUALITY }).bytes();
		const pixels = (width * width * size.height) / size.width;
		if (use === "picture" && bytes.byteLength < pixels * MIN_BYTES_PER_PIXEL) {
			return;
		}
		return {
			full: !hasClearCorners(sample) && size.width === size.height,
			src: `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`,
		};
	} catch {
		return;
	}
}

async function firstLogo(
	from: readonly string[],
	fetchImage?: FetchBannerImage
): Promise<LoadedPicture | undefined> {
	for (const url of from) {
		// biome-ignore lint/performance/noAwaitInLoops: the next address is only for when this one fails
		const logo = await bannerPicture(url, "logo", fetchImage);
		if (logo) {
			return logo;
		}
	}
}

/**
 * Everything the banner shows. Without a picture of the top story there is
 * no other one either: a large picture of something else beside the headline
 * would say the wrong thing.
 */
export async function loadBannerPictures(
	choice: Pick<BannerChoice, "lead" | "logos" | "seconds">,
	fetchImage?: FetchBannerImage
): Promise<BannerPictures> {
	const [lead, seconds, logos] = await Promise.all([
		choice.lead ? bannerPicture(choice.lead, "picture", fetchImage) : undefined,
		Promise.all(
			choice.seconds.map((url) => bannerPicture(url, "picture", fetchImage))
		),
		Promise.all(
			choice.logos.map(async ({ from, name }) => ({
				logo: await firstLogo(from, fetchImage),
				name,
			}))
		),
	]);
	// Two tools of one maker share a logo, which is shown once.
	const seen = new Set<string>();
	const tiles: BannerPictures["tiles"] = [];
	for (const { logo, name } of logos) {
		const print = logo && createHash("sha256").update(logo.src).digest("hex");
		if (logo && print && !seen.has(print) && tiles.length < MAX_LOGOS) {
			seen.add(print);
			tiles.push({ full: logo.full, logo: logo.src, name });
		}
	}
	const second = seconds.find(
		(picture) => picture !== undefined && picture.src !== lead?.src
	);
	return {
		pictures: lead ? [lead.src, ...(second ? [second.src] : [])] : [],
		tiles,
	};
}
