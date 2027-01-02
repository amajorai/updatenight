/** Checks the bytes of a downloaded picture and makes a very large one smaller. */
import type { NewsImageSkip } from "@updatenight/types/news";
import { imageSize as readHeaderSize } from "./covers-rules.ts";
import {
	type ImageSize,
	NEWS_IMAGE_MAX_PIXELS,
	sizeProblem,
} from "./news-image-rules.ts";

const PIXEL_LIMIT_RE = /maxPixels/i;
const CONVERT_WIDTH = 1200;
const CONVERT_ABOVE_BYTES = 1_500_000;
const CONVERT_ABOVE_WIDTH = 2000;

// Bun 1.4 has an image codec built in. The bun-types of the lockfile do not
// describe it yet, so the few calls used here are declared locally.
export interface BunImage {
	bytes: () => Promise<Uint8Array>;
	jpeg: (options?: { quality?: number }) => BunImage;
	metadata: () => Promise<{ format?: string; height: number; width: number }>;
	png: () => BunImage;
	resize: (width: number, height?: number) => BunImage;
	webp: (options?: { quality?: number }) => BunImage;
}
type BunImageConstructor = new (
	input: Uint8Array,
	options?: { maxPixels?: number }
) => BunImage;

export function bunImage(): BunImageConstructor {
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
