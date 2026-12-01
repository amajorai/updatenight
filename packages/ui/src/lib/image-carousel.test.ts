import { describe, expect, it } from "bun:test";
import { uniqueImageUrls } from "./image-carousel.ts";

describe("image carousel sources", () => {
	it("removes repeated image URLs without changing slide order", () => {
		expect(
			uniqueImageUrls([
				"https://images.example.test/first.png",
				"https://images.example.test/second.png",
				"https://images.example.test/first.png",
			])
		).toEqual([
			"https://images.example.test/first.png",
			"https://images.example.test/second.png",
		]);
	});

	it("keeps a single slide when the same image is supplied more than once", () => {
		const image = "https://images.example.test/repeated.png";
		expect(uniqueImageUrls([image, image, image])).toEqual([image]);
	});
});
