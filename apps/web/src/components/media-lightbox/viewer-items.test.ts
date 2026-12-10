import { describe, expect, it } from "bun:test";
import {
	captionOf,
	counterLabel,
	FALLBACK_SIZE,
	feedViewerItems,
	screenshotAlt,
	screenshotItems,
	showThumbnails,
	slidesLabel,
	thumbnailLabel,
	thumbOf,
	type ViewerItem,
	viewerLabel,
	viewerSize,
} from "./viewer-items";

const image = (id: string): ViewerItem => ({
	alt: id,
	height: 10,
	id,
	kind: "image",
	src: `https://cdn.example.com/${id}.webp`,
	width: 20,
});

describe("counterLabel", () => {
	it("reads 3 of 12", () => {
		expect(counterLabel(3, 12)).toBe("3 of 12");
	});

	it("is hidden for a single item", () => {
		expect(counterLabel(1, 1)).toBeNull();
	});
});

describe("showThumbnails", () => {
	it("starts at four items", () => {
		expect(showThumbnails(3)).toBe(false);
		expect(showThumbnails(4)).toBe(true);
		expect(showThumbnails(12)).toBe(true);
	});
});

describe("viewerLabel", () => {
	it("calls a viewer of pictures an image viewer", () => {
		expect(viewerLabel([image("a")])).toBe("Image viewer");
		expect(slidesLabel([image("a")])).toBe("Images");
	});

	it("calls a viewer of only videos a video viewer", () => {
		const video: ViewerItem = { ...image("v"), kind: "video" };
		expect(viewerLabel([video])).toBe("Video viewer");
		expect(slidesLabel([video])).toBe("Videos");
	});

	it("stays an image viewer when pictures and videos mix", () => {
		const video: ViewerItem = { ...image("v"), kind: "video" };
		expect(viewerLabel([video, image("a")])).toBe("Image viewer");
	});
});

describe("thumbnailLabel", () => {
	it("counts from one", () => {
		expect(thumbnailLabel(1, 5)).toBe("Show 2 of 5");
	});
});

describe("captionOf", () => {
	it("keeps real words and drops blanks", () => {
		expect(captionOf("  A desk  ")).toBe("A desk");
		expect(captionOf("   ")).toBeUndefined();
		expect(captionOf(undefined)).toBeUndefined();
	});
});

describe("viewerSize", () => {
	it("uses the real size when it is known", () => {
		expect(viewerSize({ height: 900, width: 600 })).toEqual({
			height: 900,
			width: 600,
		});
	});

	it("falls back to a wide shape when it is not", () => {
		expect(viewerSize({ height: 0, width: 0 })).toEqual(FALLBACK_SIZE);
		expect(viewerSize({ height: 500, width: 0 })).toEqual(FALLBACK_SIZE);
	});
});

describe("thumbOf", () => {
	it("prefers a small picture, then the picture, then the still", () => {
		expect(thumbOf({ ...image("a"), thumb: "t.webp" })).toBe("t.webp");
		expect(thumbOf(image("a"))).toBe("https://cdn.example.com/a.webp");
		expect(
			thumbOf({ ...image("v"), kind: "video", poster: "still.webp" })
		).toBe("still.webp");
		expect(thumbOf({ ...image("v"), kind: "video" })).toBeUndefined();
	});
});

describe("screenshotAlt", () => {
	it("is the name alone for one screenshot, numbered for several", () => {
		expect(screenshotAlt("Linear", 0, 1)).toBe("Linear");
		expect(screenshotAlt("Linear", 1, 3)).toBe("Linear screenshot 2");
	});
});

describe("screenshotItems", () => {
	it("keys each item by its address and never adds a caption", () => {
		const items = screenshotItems(
			["https://a.test/1.png", "https://a.test/2.png"],
			"Linear",
			{ "https://a.test/2.png": { height: 600, width: 800 } }
		);
		expect(items.map((item) => item.id)).toEqual([
			"https://a.test/1.png",
			"https://a.test/2.png",
		]);
		expect(items[0]).toMatchObject({ ...FALLBACK_SIZE, kind: "image" });
		expect(items[1]).toMatchObject({ height: 600, width: 800 });
		expect(items.some((item) => item.caption)).toBe(false);
	});
});

describe("feedViewerItems", () => {
	const media = [
		{
			alt: "A desk",
			height: 1200,
			url: "https://m.test/1.webp",
			width: 1600,
		},
		{
			alt: "Photo 2 of 4 from Ada",
			height: 0,
			url: "https://m.test/2.mp4",
			kind: "video" as const,
			poster: "https://m.test/2.jpg",
			width: 0,
		},
		{
			alt: "Not a player",
			height: 0,
			kind: "embed" as const,
			url: "https://example.com/nothing",
			width: 0,
		},
		{
			alt: "Talk",
			height: 0,
			kind: "embed" as const,
			url: "https://youtu.be/dQw4w9WgXcQ",
			width: 0,
		},
	];

	it("captions only what the author wrote and drops unknown players", () => {
		const items = feedViewerItems(media, ["A desk", "", "", ""]);
		expect(items.map((item) => item.kind)).toEqual([
			"image",
			"video",
			"embed",
		]);
		expect(items[0]?.caption).toBe("A desk");
		expect(items[1]?.caption).toBeUndefined();
		expect(items[1]?.alt).toBe("Photo 2 of 4 from Ada");
		expect(items[2]?.src).toContain("/embed/dQw4w9WgXcQ");
		expect(items[2]?.src).toContain("autoplay=0");
		expect(items[2]?.poster).toContain("dQw4w9WgXcQ");
	});

	it("gives every item its own id", () => {
		const ids = feedViewerItems(media, []).map((item) => item.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
