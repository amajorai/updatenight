import { describe, expect, it } from "bun:test";
import { importPatch } from "./import-patch.ts";

const scraped = {
	categories: ["components"],
	componentPreview: { type: "image", url: "https://ui.example.com/og.png" },
	description: "From the page.",
	docsUrl: "https://ui.example.com/docs/components/button",
	name: "Button",
	tagline: "From the page.",
};

describe("importing a library again", () => {
	it("only fills what is missing in an entry written by hand", () => {
		const row = {
			description: "Written by hand.",
			name: "The Button",
			source: { kind: "manual" },
			tagline: " ",
		};
		expect(importPatch(row, scraped)).toEqual({
			componentPreview: scraped.componentPreview,
			docsUrl: scraped.docsUrl,
			tagline: "From the page.",
		});
		const unmarked = importPatch({ ...row, source: undefined }, scraped);
		expect(unmarked).not.toHaveProperty("description");
	});

	it("updates an imported entry, but never with an empty text", () => {
		const row = {
			description: "Old text.",
			name: "Button",
			source: { kind: "component-library" },
			tagline: "Old text.",
		};
		expect(importPatch(row, scraped)).toEqual(scraped);
		const empty = importPatch(row, {
			...scraped,
			description: "",
			tagline: "",
		});
		expect(empty).not.toHaveProperty("description");
		expect(empty).not.toHaveProperty("tagline");
		expect(empty.name).toBe("Button");
	});

	it("keeps a photo of the live demo", () => {
		const row = {
			componentPreview: {
				type: "image",
				url: "https://assets.example.com/component-captures/button-1.webp",
			},
			source: { kind: "component-library" },
		};
		expect(importPatch(row, scraped)).not.toHaveProperty("componentPreview");
	});
});
