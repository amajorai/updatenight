import { describe, expect, test } from "bun:test";
import { componentMediaUrl, hasComponentPicture } from "./component-media";

describe("componentMediaUrl", () => {
	test("keeps a real picture", () => {
		const url =
			"https://pub.example.r2.dev/component-captures/abc-1a2b3c4d.webp";
		expect(componentMediaUrl(url)).toBe(url);
	});

	test("drops social share cards", () => {
		for (const url of [
			"https://ui.example.com/og/button.png",
			"https://ui.example.com/api/og?title=Button",
			"https://ui.example.com/opengraph-image.png",
			"https://ui.example.com/_mintlify/api/og?x=1",
		]) {
			expect(componentMediaUrl(url)).toBeUndefined();
		}
	});

	test("drops plain http and empty values", () => {
		expect(componentMediaUrl("http://ui.example.com/a.png")).toBeUndefined();
		expect(componentMediaUrl(undefined)).toBeUndefined();
	});
});

describe("hasComponentPicture", () => {
	test("is true for a live demo or a captured photo", () => {
		expect(hasComponentPicture({ type: "demo", demoId: "button" })).toBe(true);
		expect(
			hasComponentPicture({
				type: "image",
				url: "https://pub.example.r2.dev/component-captures/a.webp",
				background: "#111111",
			})
		).toBe(true);
	});

	test("is false when only a share card exists", () => {
		expect(
			hasComponentPicture(
				{ type: "image", url: "https://ui.example.com/og/a.png" },
				"https://ui.example.com/og/b.png"
			)
		).toBe(false);
	});
});
