import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AttachmentCarousel } from "./attachment-carousel";
import {
	type CarouselPhoto,
	frontIndex,
	keyStep,
	ringShapeFor,
	singleRatio,
	spotOf,
	stepsToFront,
} from "./carousel-geometry";

function photo(n: number, alt = `A desk, shot ${n}`): CarouselPhoto {
	return {
		alt,
		height: 1600,
		url: `https://media.example.com/posts/u1/${n}.webp`,
		width: 1200,
	};
}

/** Where the ring rests after a run of key presses, as the ring turns it. */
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

	test("is a focusable carousel group with a counter", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel
				author="Ada"
				photos={[photo(1), photo(2), photo(3)]}
			/>
		);
		expect(html).toContain('aria-roledescription="carousel"');
		expect(html).toContain('aria-label="Photos from Ada"');
		expect(html).toContain('tabindex="0"');
		expect(html).toContain(">1 / 3<");
		expect(html).toContain("Photo 1 of 3");
		expect(html.match(/aria-roledescription="slide"/g)?.length).toBe(3);
	});

	test("one photo is a single still card that opens, with no ring or counter", () => {
		const html = renderToStaticMarkup(
			<AttachmentCarousel author="Ada" photos={[photo(1, "")]} />
		);
		expect(html.match(/<img /g)?.length).toBe(1);
		expect(html).toContain('alt="Photo 1 of 1 from Ada"');
		expect(html).toContain('aria-haspopup="dialog"');
		expect(html).not.toContain("aria-roledescription");
		expect(html).not.toContain("1 / 1");
	});

	test("no photos draw nothing", () => {
		expect(
			renderToStaticMarkup(<AttachmentCarousel author="Ada" photos={[]} />)
		).toBe("");
	});
});

describe("turning the ring", () => {
	test("the arrow keys bring the next and the previous photo to the front", () => {
		expect(pressKeys(["ArrowRight"], 3)).toBe(1);
		expect(pressKeys(["ArrowRight", "ArrowRight", "ArrowRight"], 3)).toBe(0);
		expect(pressKeys(["ArrowLeft"], 4)).toBe(3);
		expect(pressKeys(["ArrowLeft", "ArrowLeft", "ArrowRight"], 4)).toBe(3);
		expect(keyStep("ArrowUp")).toBe(0);
	});

	test("a click on a back card turns the short way round to it", () => {
		expect(stepsToFront(3, 0, 4)).toBe(-1);
		expect(stepsToFront(1, 0, 4)).toBe(1);
		expect(stepsToFront(2, 0, 3)).toBe(-1);
		expect(stepsToFront(0, 5, 4)).toBe(-1);
	});

	test("the front card is whole and painted over the others", () => {
		const shape = ringShapeFor(3);
		const front = spotOf(0, 0, 3, shape);
		expect(front.scale).toBe(1);
		expect(front.x).toBeCloseTo(0);
		for (const index of [1, 2]) {
			expect(spotOf(index, 0, 3, shape).z).toBeLessThan(front.z);
		}
	});

	test("of two photos the back one shows beside the front one, not behind it", () => {
		const shape = ringShapeFor(2);
		const back = spotOf(1, 0, 2, shape);
		// More than a third of a card to the right, and still large.
		expect(back.x).toBeGreaterThan(0.33);
		expect(back.scale).toBeGreaterThan(0.75);
	});

	test("of four photos the back one rides above the front card's top edge", () => {
		const shape = ringShapeFor(4);
		const back = spotOf(2, 0, 4, shape);
		const backTop = back.y - back.scale / 2;
		expect(backTop).toBeLessThan(-0.5);
	});

	test("a single photo keeps its shape within 4:5 and 1.91:1", () => {
		expect(singleRatio(1200, 800)).toBe(1.5);
		expect(singleRatio(1000, 3000)).toBe(0.8);
		expect(singleRatio(4000, 1000)).toBe(1.91);
		expect(singleRatio(0, 0)).toBe(1);
	});
});
