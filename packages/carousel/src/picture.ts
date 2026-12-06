import type { ImageData, Slide } from "./types";

/** Only a picture loaded by `loadImage` is drawn; any other string is not. */
export function isImageData(src: string | undefined): src is ImageData {
	return typeof src === "string" && src.startsWith("data:image/");
}

/**
 * Whether a slide has a picture to draw. Every tool and story slide should
 * have one, as its card on the site has: a tool its cover, or its logo as
 * the last resort, a story its picture. The pipeline leaves out an item
 * this says no to. The end slide is words only and always passes.
 */
export function hasPicture(slide: Slide): boolean {
	if (slide.type === "tool") {
		return isImageData(slide.cover) || isImageData(slide.logo);
	}
	if (slide.type === "news") {
		return isImageData(slide.image);
	}
	return true;
}
