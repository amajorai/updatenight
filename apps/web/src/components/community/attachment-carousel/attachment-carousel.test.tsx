import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AttachmentCarousel } from "./attachment-carousel";
import {
	boxRatio,
	CARD_WIDTH,
	type CarouselPhoto,
	frontIndex,
	keyStep,
	photoRatio,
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

	test("offers smaller copies of a photo, and keeps a GIF or a draft as it is", () => {
		const draw = (url: string) =>
			renderToStaticMarkup(
				<AttachmentCarousel author="Ada" photos={[{ ...photo(1), url }]} />
			);
		const html = draw("https://media.example.com/posts/u1/1.webp");
		expect(html).toContain("w=640&amp;q=75 640w");
		expect(html).toContain('sizes="(min-width: 700px) 360px, 100vw"');
		expect(draw("https://media.example.com/a.gif")).not.toContain("640w");
		expect(draw("blob:https://updatenight.com/1")).not.toContain("640w");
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

	test("every photo keeps its own shape in one shared box", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada"
				photos={[
					photo(1, "Wide", { height: 900, width: 1600 }),
					photo(2, "Tall"),
					photo(3, "Square", { height: 1000, width: 1000 }),
				]}
			/>
		);
		expect(html).toContain(`--un-car-ratio:${16 / 9 / 1.8}`);
		expect(html).toContain(`--un-car-own:${16 / 9}`);
		expect(html).toContain("--un-car-own:0.75");
		expect(html).toContain("--un-car-own:1");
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
		expect(html).toContain("un-car-single");
		expect(html).toContain('aria-haspopup="dialog"');
		expect(html).toContain("--un-car-ratio:1.5");
		expect(html).toContain("--un-car-own:1.5");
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

	test("the front photo is full size, in the middle, over the others", () => {
		const front = spotOf(0, 0, 4);
		expect(front.scale).toBe(1);
		expect(front.x).toBeCloseTo(0);
		expect(front.y).toBeCloseTo(0);
		for (const index of [1, 2, 3]) {
			expect(spotOf(index, 0, 4).z).toBeLessThan(front.z);
		}
	});

	test("no photo is tilted: a spot has no angle", () => {
		for (const turn of [0, 0.3, 1.5]) {
			expect(Object.keys(spotOf(1, turn, 3)).sort()).toEqual([
				"scale",
				"x",
				"y",
				"z",
			]);
		}
	});

	test("the photo at the back shows over the front photo's top edge", () => {
		for (const count of [2, 3, 4, 5, 6]) {
			const back = spotOf(Math.floor(count / 2), 0, count);
			expect(back.y - back.scale / 2).toBeLessThan(-0.5);
		}
	});

	test("every photo stays inside the column all the way round", () => {
		for (const count of [2, 3, 4, 5, 6]) {
			for (let step = 0; step <= count * 10; step++) {
				for (let index = 0; index < count; index++) {
					const spot = spotOf(index, step / 10, count);
					const reach =
						Math.abs(spot.x * CARD_WIDTH) + (spot.scale * CARD_WIDTH) / 2;
					expect(reach).toBeLessThanOrEqual(0.5 + 1e-6);
				}
			}
		}
	});

	test("a photo's own shape is kept, whatever it is", () => {
		expect(photoRatio(1200, 800)).toBe(1.5);
		expect(photoRatio(1000, 3000)).toBe(1 / 3);
		expect(photoRatio(4000, 1000)).toBe(4);
		expect(photoRatio(0, 0)).toBeNull();
	});

	test("the box is as tall as the tallest photo, between 4:5 and 2:1", () => {
		expect(boxRatio([1.5])).toBe(1.5);
		expect(boxRatio([1.5, 16 / 9])).toBe(1.5);
		expect(boxRatio([4, 3])).toBe(2);
		expect(boxRatio([1 / 3, 9 / 16])).toBe(0.8);
		expect(boxRatio([0.75])).toBe(0.8);
		expect(boxRatio([])).toBe(16 / 9);
	});

	test("the box is never so tall that a wide front photo leaves a gap", () => {
		expect(boxRatio([1.5, 2 / 3, 1])).toBeCloseTo(1.5 / 1.8);
		expect(boxRatio([2, 9 / 16])).toBeCloseTo(2 / 1.8);
	});
});
