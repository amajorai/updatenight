import { describe, expect, it } from "bun:test";
import { articleUrl, photoAlt, photoBox, photoGroups } from "./post-media";
import { SITE_URL } from "./site";

describe("photoBox", () => {
	it("keeps the shape of a photo over the full width", () => {
		expect(photoBox({ height: 600, width: 1200 })).toEqual({
			aspectRatio: 2,
			width: "100%",
		});
	});

	it("draws a phone screenshot narrower instead of a screen long", () => {
		expect(photoBox({ height: 2000, width: 1000 })).toEqual({
			aspectRatio: 0.5,
			width: "63%",
		});
	});

	it("has a shape for a photo without a size", () => {
		expect(photoBox({ height: 0, width: 0 }).aspectRatio).toBeCloseTo(16 / 9);
	});
});

describe("photoGroups", () => {
	it("keeps the order of the author", () => {
		expect(photoGroups([1, 2])).toEqual({ groups: [[1], [2]], stacked: false });
		expect(photoGroups([1, 2, 3])).toEqual({
			groups: [[1], [2, 3]],
			stacked: false,
		});
		expect(photoGroups([1, 2, 3, 4])).toEqual({
			groups: [
				[1, 2],
				[3, 4],
			],
			stacked: true,
		});
	});
});

describe("photoAlt", () => {
	it("falls back to which photo it is", () => {
		expect(photoAlt(" A lamp ", 0, 2, "Ada")).toBe("A lamp");
		expect(photoAlt("", 1, 2, "Ada")).toBe("Photo 2 of 2 from Ada");
	});
});

describe("articleUrl", () => {
	it("is the article's page on the website", () => {
		expect(articleUrl("a1")).toBe(`${SITE_URL}/articles/a1`);
	});
});
