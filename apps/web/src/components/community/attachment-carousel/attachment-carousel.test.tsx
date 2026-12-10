import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AttachmentCarousel } from "./attachment-carousel";
import {
	type CarouselPhoto,
	frameRatio,
	frontIndex,
	keyStep,
	spotOf,
	stepsToFront,
} from "./carousel-geometry";

function photo(
	n: number,
	alt = `A desk, shot ${n}`,
	size = { height: 1600, width: 1200 }
): CarouselPhoto {
	return {
		alt,
		url: `https://media.example.com/posts/u1/${n}.webp`,
		...size,
	};
}

/** Where the carousel rests after a run of key presses, as it turns. */
function pressKeys(keys: string[], count: number): number {
	let turn = 0;
	for (const key of keys) {
		turn = Math.round(turn) + keyStep(key);
	}
	return frontIndex(turn, count);
}

describe("AttachmentCarousel", () => {
	test("draws every photo with its description, lazily", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada Lovelace"
				photos={[photo(1), photo(2, "  "), photo(3)]}
			/>
		);
		expect(html.match(/<img /g)?.length).toBe(3);
		expect(html).toContain('alt="A desk, shot 1"');
		expect(html).toContain('alt="Photo 2 of 3 from Ada Lovelace"');
		expect(html).toContain('alt="A desk, shot 3"');
		expect(html.match(/loading="lazy"/g)?.length).toBe(3);
		expect(html.match(/decoding="async"/g)?.length).toBe(3);
		expect(html).toContain('src="https://media.example.com/posts/u1/2.webp"');
	});

	test("is a focusable carousel group with dots and a spoken position", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada"
				photos={[photo(1), photo(2), photo(3)]}
			/>
		);
		expect(html).toContain('aria-roledescription="carousel"');
		expect(html).toContain('aria-label="Photos from Ada"');
		expect(html).toContain('tabindex="0"');
		expect(html.match(/aria-roledescription="slide"/g)?.length).toBe(3);
		expect(html.match(/class="un-car-dot"/g)?.length).toBe(3);
		expect(html.match(/data-current="true"/g)?.length).toBe(1);
		expect(html).toContain("Photo 1 of 3");
		expect(html).not.toContain("1 / 3");
		expect(html).toContain('aria-label="Previous photo"');
		expect(html).toContain('aria-label="Next photo"');
	});

	test("the frame takes the first photo's shape before anything loads", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada"
				photos={[
					photo(1, "Wide", { height: 900, width: 1600 }),
					photo(2, "Tall"),
				]}
			/>
		);
		expect(html).toContain(`--un-car-ratio:${16 / 9}`);
		expect(html).toContain("--un-car-depth:1");
	});

	test("one photo stands on its own, full width, with no carousel or dots", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada"
				photos={[photo(1, "", { height: 800, width: 1200 })]}
			/>
		);
		expect(html.match(/<img /g)?.length).toBe(1);
		expect(html).toContain('alt="Photo 1 of 1 from Ada"');
		expect(html).toContain('class="un-car-single"');
		expect(html).toContain('aria-haspopup="dialog"');
		expect(html).toContain("--un-car-ratio:1.5");
		expect(html).not.toContain("aria-roledescription");
		expect(html).not.toContain("un-car-dot");
	});

	test("no photos draw nothing", () => {
		expect(
			renderToStaticMarkup(<AttachmentCarousel author="Ada" photos={[]} />)
		).toBe("");
	});
});

describe("turning the carousel", () => {
	test("the arrow keys bring the next and the previous photo to the front", () => {
		expect(pressKeys(["ArrowRight"], 3)).toBe(1);
		expect(pressKeys(["ArrowRight", "ArrowRight", "ArrowRight"], 3)).toBe(0);
		expect(pressKeys(["ArrowLeft"], 4)).toBe(3);
		expect(pressKeys(["ArrowLeft", "ArrowLeft", "ArrowRight"], 4)).toBe(3);
		expect(keyStep("ArrowUp")).toBe(0);
	});

	test("a click on a photo behind turns the short way round to it", () => {
		expect(stepsToFront(3, 0, 4)).toBe(-1);
		expect(stepsToFront(1, 0, 4)).toBe(1);
		expect(stepsToFront(2, 0, 3)).toBe(-1);
		expect(stepsToFront(0, 5, 4)).toBe(-1);
	});

	test("the front photo fills the frame, straight, over the others", () => {
		const front = spotOf(0, 0, 4, "full");
		expect(front.scale).toBe(1);
		expect(front.angle).toBeCloseTo(0);
		expect(front.x).toBeCloseTo(0);
		expect(front.y).toBeCloseTo(0);
		for (const index of [1, 2, 3]) {
			expect(spotOf(index, 0, 4, "full").z).toBeLessThan(front.z);
		}
	});

	test("the photos behind lean and show over the front photo's top edge", () => {
		for (const count of [2, 3, 4]) {
			const back = spotOf(count - 1, 0, count, "full");
			expect(back.y - back.scale / 2).toBeLessThan(-0.5);
			expect(back.angle).not.toBe(0);
		}
	});

	test("half way round, a photo is wholly outside the frame", () => {
		// Photo 0 of 3 at turn 0.5 is half way out on its way to the back.
		const leaving = spotOf(0, 0.5, 3, "full");
		expect(leaving.x + leaving.scale / 2).toBeLessThan(-0.5);
	});

	test("with less motion the photos stand flat and only slide", () => {
		for (const index of [1, 2]) {
			const spot = spotOf(index, 0, 3, "plain");
			expect(spot.angle).toBe(0);
			expect(spot.scale).toBe(1);
			expect(spot.y).toBe(0);
		}
		const sliding = spotOf(0, 0.25, 3, "plain");
		expect(sliding.scale).toBe(1);
		expect(sliding.x).toBeLessThan(0);
	});

	test("the frame keeps the photo's shape within 4:5 and 16:9", () => {
		expect(frameRatio(1200, 800)).toBe(1.5);
		expect(frameRatio(1000, 3000)).toBe(0.8);
		expect(frameRatio(4000, 1000)).toBe(16 / 9);
		expect(frameRatio(0, 0)).toBe(16 / 9);
	});
});
