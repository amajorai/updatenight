import { ImageResponse } from "@takumi-rs/image-response";
import { createElement } from "react";
import { fontsFor } from "./fonts";
import { SlideView } from "./slides/slide";
import { SIZES } from "./theme";
import {
	type CarouselFormat,
	MAX_SLIDES,
	type Slide,
	type SlidePlace,
} from "./types";

/** Every text of a slide in one string, without its pictures. */
function textOf(slide: Slide): string {
	return Object.values(slide)
		.flat()
		.filter(
			(value): value is string =>
				typeof value === "string" && !value.startsWith("data:")
		)
		.join(" ");
}

/**
 * Draw one slide as a PNG. Nothing is read from the network: pictures come
 * in as data URLs (see ./images.ts), emoji are left out instead of fetched,
 * and the one font file is read from this package.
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
			fonts: await fontsFor(textOf(slide)),
			format: "png",
		}
	);
	return Buffer.from(await response.arrayBuffer());
}

export interface CarouselOptions {
	/** The day of the carousel, as `YYYY-MM-DD`, shown on the first slide. */
	date?: string;
}

/**
 * Draw every slide of a carousel in one format, in order. The first slide
 * is the face of the post: a tool or a story, never a cover. Pick the
 * slides with `pickSlides`.
 */
export function renderCarousel(
	slides: Slide[],
	format: CarouselFormat,
	options: CarouselOptions = {}
): Promise<Buffer[]> {
	if (slides.length === 0 || slides.length > MAX_SLIDES) {
		throw new Error(
			`A carousel has 1 to ${MAX_SLIDES} slides, got ${slides.length}.`
		);
	}
	return Promise.all(
		slides.map((slide, index) =>
			renderSlide(slide, {
				date: options.date,
				format,
				index,
				total: slides.length,
			})
		)
	);
}
