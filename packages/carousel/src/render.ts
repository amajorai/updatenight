import { ImageResponse } from "@takumi-rs/image-response";
import { createElement } from "react";
import { FONTS } from "./fonts";
import { SlideView } from "./slides/slide";
import { SIZES } from "./theme";
import {
	type CarouselFormat,
	MAX_SLIDES,
	type Slide,
	type SlidePlace,
} from "./types";

/**
 * Draw one slide as a PNG. Nothing is read from the network or the disk:
 * pictures come in as data URLs (see ./images.ts) and emoji are left out
 * instead of fetched.
 */
export async function renderSlide(
	slide: Slide,
	place: SlidePlace
): Promise<Buffer> {
	const response = new ImageResponse(
		createElement(SlideView, { place, slide }),
		{
			...SIZES[place.format],
			emoji: "from-font",
			fonts: FONTS,
			format: "png",
		}
	);
	return Buffer.from(await response.arrayBuffer());
}

/** Draw every slide of a carousel in one format, in order. */
export function renderCarousel(
	slides: Slide[],
	format: CarouselFormat
): Promise<Buffer[]> {
	if (slides.length === 0 || slides.length > MAX_SLIDES) {
		throw new Error(
			`A carousel has 1 to ${MAX_SLIDES} slides, got ${slides.length}.`
		);
	}
	return Promise.all(
		slides.map((slide, index) =>
			renderSlide(slide, { format, index, total: slides.length })
		)
	);
}
