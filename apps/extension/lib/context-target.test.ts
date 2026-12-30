import { describe, expect, it } from "bun:test";
import { imageWords, linkWords } from "./context-target";

const target = {
	linkText: " Read the guide ",
	linkUrl: "https://example.com/guide",
	imageAlt: "A blue door",
	imageUrl: "https://example.com/door.png",
};

describe("the words of what was right-clicked", () => {
	it("belong to the address the browser gave", () => {
		expect(linkWords(target, "https://example.com/guide")).toBe("Read the guide");
		expect(imageWords(target, "https://example.com/door.png")).toBe("A blue door");
	});

	it("are left out when they come from an earlier right-click", () => {
		expect(linkWords(target, "https://example.com/other")).toBe("");
		expect(imageWords(target, "https://example.com/window.png")).toBe("");
		expect(linkWords(null, "https://example.com/guide")).toBe("");
	});
});
