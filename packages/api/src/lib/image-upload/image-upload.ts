import {
	newImageKey,
	openPublicR2Bucket,
	putR2File,
	type R2Env,
} from "../r2-storage.ts";
import { type CleanPicture, lettersAt } from "./byte-reader.ts";
import { cleanJpeg } from "./clean-jpeg.ts";
import { cleanGif, cleanPng, cleanWebp } from "./clean-picture.ts";

/*
 * Photos that members upload, for posts and for the AI chat. What a file is
 * comes from its bytes, never from its name or the type the browser gives.
 * What is stored holds only the picture: the place, time and device a camera
 * writes into a photo are left out. Each route keeps its own switch, its own
 * budget and its own record of who uploaded what.
 *
 *   const read = await readUploadedImage(form.get("file"));
 *   if ("error" in read) return c.json({ error: read.error }, read.status);
 *   const stored = await storeImage(env, `posts/${user.id}`, read.image, "...");
 */

export const MAX_IMAGE_MEGABYTES = 8;
export const MAX_IMAGE_BYTES = MAX_IMAGE_MEGABYTES * 1024 * 1024;
/** The largest request that carries one image: the file and its form around it. */
export const MAX_IMAGE_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
/** A small file can claim a huge picture, which a phone could not draw. */
export const MAX_IMAGE_PIXELS = 64_000_000;
const MAX_IMAGE_SIDE = 16_384;

export type UploadImageType =
	| "image/gif"
	| "image/jpeg"
	| "image/png"
	| "image/webp";

/** A picture that was checked and is ready to store. */
export interface CheckedImage extends CleanPicture {
	type: UploadImageType;
}

const WRONG_TYPE = "Pick a JPEG, PNG, WebP or GIF photo.";
const TOO_LARGE = `Pick a photo up to ${MAX_IMAGE_MEGABYTES} MB.`;
const DAMAGED = "This photo is damaged or not complete.";
const TOO_MANY_PIXELS = "This photo has too many pixels. Pick a smaller one.";

/** The type of a JPEG, PNG, WebP or GIF, read from its first bytes. */
export function imageTypeOf(bytes: Uint8Array): UploadImageType | null {
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return "image/jpeg";
	}
	if (lettersAt(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") {
		return "image/png";
	}
	const start = lettersAt(bytes, 0, 6);
	if (start === "GIF87a" || start === "GIF89a") {
		return "image/gif";
	}
	return lettersAt(bytes, 0, 4) === "RIFF" && lettersAt(bytes, 8, 4) === "WEBP"
		? "image/webp"
		: null;
}

const CLEANERS: Record<
	UploadImageType,
	(bytes: Uint8Array) => CleanPicture | null
> = {
	"image/gif": cleanGif,
	"image/jpeg": cleanJpeg,
	"image/png": cleanPng,
	"image/webp": cleanWebp,
};

/** Checks the bytes of a picture and strips what does not draw it. */
export function checkImage(
	bytes: Uint8Array
): { image: CheckedImage } | { error: string } {
	if (bytes.length > MAX_IMAGE_BYTES) {
		return { error: TOO_LARGE };
	}
	const type = imageTypeOf(bytes);
	if (!type) {
		return { error: WRONG_TYPE };
	}
	const picture = CLEANERS[type](bytes);
	if (!(picture && picture.width > 0 && picture.height > 0)) {
		return { error: DAMAGED };
	}
	if (
		picture.width * picture.height > MAX_IMAGE_PIXELS ||
		Math.max(picture.width, picture.height) > MAX_IMAGE_SIDE
	) {
		return { error: TOO_MANY_PIXELS };
	}
	return { image: { ...picture, type } };
}

/**
 * The checked picture in a form field, or what to answer instead. The size is
 * looked at before the file is read.
 */
export async function readUploadedImage(
	field: unknown
): Promise<{ image: CheckedImage } | { error: string; status: 400 | 413 }> {
	if (!(field instanceof File)) {
		return { error: "No file provided", status: 400 };
	}
	if (field.size > MAX_IMAGE_BYTES) {
		return { error: TOO_LARGE, status: 413 };
	}
	const checked = checkImage(new Uint8Array(await field.arrayBuffer()));
	return "error" in checked ? { ...checked, status: 400 } : checked;
}

/**
 * Stores a checked picture in the site's public bucket under a new random
 * name in `folder`. Null when storage is not set up or refuses the file.
 */
export async function storeImage(
	env: R2Env,
	folder: string,
	image: CheckedImage,
	logLabel: string
): Promise<{ key: string; url: string } | null> {
	const bucket = openPublicR2Bucket(env);
	if (!bucket) {
		return null;
	}
	const file = new File([image.bytes], "photo", { type: image.type });
	const key = newImageKey(folder, file);
	return (await putR2File(bucket, key, file, logLabel))
		? { key, url: `${bucket.publicUrl}/${key}` }
		: null;
}
