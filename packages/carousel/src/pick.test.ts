import { describe, expect, test } from "bun:test";
import { pickSlides } from "./pick";
import { hasPicture } from "./picture";
import {
	MAX_SLIDES,
	type NewsSlide,
	type Slide,
	type ToolSlide,
} from "./types";

const PICTURE = "data:image/png;base64,AAAA";

function tool(name: string, picture: Partial<ToolSlide> = {}): ToolSlide {
	return { type: "tool", kind: "tool", name, ...picture };
}

function story(title: string, picture: Partial<NewsSlide> = {}): NewsSlide {
	return { type: "news", title, ...picture };
}

function nameOf(slide: Slide): string {
	if (slide.type === "tool") {
		return slide.name;
	}
	return slide.type === "news" ? slide.title : "end";
}

const names = (slides: Slide[]) => slides.map(nameOf);

describe("pickSlides", () => {
	test("opens on the first tool: there is no cover or intro slide", () => {
		const slides = pickSlides(
			[tool("A", { cover: PICTURE }), tool("B", { logo: PICTURE })],
			[story("S", { image: PICTURE })]
		);
		expect(slides.map((slide) => slide.type)).toEqual([
			"tool",
			"tool",
			"news",
			"end",
		]);
		expect(names(slides)[0]).toBe("A");
	});

	test("opens on the first story on a day without a tool", () => {
		const slides = pickSlides([tool("A")], [story("S", { image: PICTURE })]);
		expect(slides.map((slide) => slide.type)).toEqual(["news", "end"]);
	});

	test("every slide has a picture: items without one are skipped", () => {
		const slides = pickSlides(
			[
				tool("bare"),
				tool("cover", { cover: PICTURE }),
				tool("not loaded", { cover: "https://example.com/a.png" }),
				tool("logo", { logo: PICTURE }),
			],
			[
				story("bare"),
				story("outlet logo", { logo: PICTURE }),
				story("own", { image: PICTURE }),
			]
		);
		expect(slides.every(hasPicture)).toBe(true);
		expect(names(slides)).toEqual([
			"cover",
			"logo",
			"own",
			"outlet logo",
			"end",
		]);
	});

	test("an own picture comes before a logo, a logo before leaving a place empty", () => {
		const slides = pickSlides(
			[tool("logo only", { logo: PICTURE }), tool("cover", { cover: PICTURE })],
			[
				story("outlet logo", { logo: PICTURE }),
				story("own 1", { image: PICTURE }),
				story("own 2", { image: PICTURE, logo: PICTURE }),
			],
			{ tools: 1, stories: 2 }
		);
		expect(names(slides)).toEqual(["cover", "own 1", "own 2", "end"]);

		const logos = pickSlides(
			[],
			[story("bare"), story("outlet logo", { logo: PICTURE })]
		);
		expect(names(logos)).toEqual(["outlet logo", "end"]);
	});

	test("keeps to the counts asked and to the slide limit", () => {
		const many = Array.from({ length: 12 }, (_, i) =>
			tool(`T${i}`, { cover: PICTURE })
		);
		const news = Array.from({ length: 5 }, (_, i) =>
			story(`S${i}`, { image: PICTURE })
		);
		expect(pickSlides(many, news, { tools: 2, stories: 1 })).toHaveLength(4);

		const full = pickSlides(many, news, { tools: 9, stories: 3 });
		expect(full).toHaveLength(MAX_SLIDES);
		// Tools give way, so the stories keep their places.
		expect(full.filter((slide) => slide.type === "news")).toHaveLength(3);
		expect(full.at(-1)?.type).toBe("end");
	});

	test("ends on the given end slide", () => {
		const slides = pickSlides([tool("A", { cover: PICTURE })], [], {
			end: { type: "end", handle: "@example" },
		});
		expect(slides.at(-1)).toEqual({ type: "end", handle: "@example" });
	});

	test("gives no carousel when nothing has a picture", () => {
		expect(pickSlides([tool("A")], [story("S")])).toEqual([]);
		expect(pickSlides([], [])).toEqual([]);
	});
});
