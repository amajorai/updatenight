import { describe, expect, it } from "bun:test";
import {
	cleanTagline,
	componentTitle,
	decideComponentStatus,
	genericValues,
	MAX_TAGLINE_LENGTH,
	usefulDescription,
} from "./rules.ts";

describe("component taglines", () => {
	it("keeps the first sentence without marketing filler", () => {
		expect(
			cleanTagline(
				"A beautiful, fully customizable accordion built on Radix. It ships with 12 variants."
			)
		).toBe("An accordion built on Radix.");
		expect(cleanTagline("Stunning animated beam \u2014 for your hero.")).toBe(
			"Animated beam, for your hero."
		);
	});

	it("cuts long text at a word boundary within 90 characters", () => {
		const tagline = cleanTagline(
			"A card perspective effect where hovering over the card elevates the card elements and tilts the whole card in three dimensions"
		);
		expect(tagline.length).toBeLessThanOrEqual(MAX_TAGLINE_LENGTH);
		expect(tagline.endsWith(" ")).toBe(false);
		expect(tagline.startsWith("A card perspective effect")).toBe(true);
	});

	it("is empty without a description", () => {
		expect(cleanTagline(undefined)).toBe("");
		expect(cleanTagline("   ")).toBe("");
	});
});

describe("component status", () => {
	it("publishes only with a published library, a name and a description or preview", () => {
		const base = { libraryPublished: true, name: "Button", hasPreview: false };
		expect(decideComponentStatus({ ...base, description: "A button." })).toBe(
			"published"
		);
		expect(decideComponentStatus({ ...base, hasPreview: true })).toBe(
			"published"
		);
		expect(decideComponentStatus(base)).toBe("draft");
		expect(
			decideComponentStatus({
				...base,
				description: "A button.",
				libraryPublished: false,
			})
		).toBe("draft");
		expect(
			decideComponentStatus({ ...base, description: "x", name: " " })
		).toBe("draft");
	});
});

describe("useful descriptions", () => {
	it("drops placeholders and page titles, keeps real text", () => {
		const libs = ["shadcn-ng", "shadcn-ng-x1"];
		expect(usefulDescription("A ui component.", "Float")).toBe("");
		expect(usefulDescription("An UI component", "Float")).toBe("");
		expect(usefulDescription("Accordion - shadcn-ng", "Accordion", libs)).toBe(
			""
		);
		expect(usefulDescription("Accordion | shadcn-ng", "Accordion", libs)).toBe(
			""
		);
		expect(usefulDescription("Accordion.", "Accordion")).toBe("");
		expect(
			usefulDescription(
				"Biome - One toolchain for your web project",
				"Biome",
				libs
			)
		).toBe("Biome - One toolchain for your web project");
		expect(usefulDescription("  A  button. ", "Button")).toBe("A button.");
		expect(usefulDescription(undefined, "Button")).toBe("");
	});
});

describe("generic page values", () => {
	it("treats a value most pages share as the site default", () => {
		const generic = genericValues(
			["site", "site", "site", "own", undefined, "site"],
			["library text"]
		);
		expect(generic.has("site")).toBe(true);
		expect(generic.has("own")).toBe(false);
		expect(generic.has("library text")).toBe(true);
		expect(genericValues(["a", "a"]).size).toBe(0);
	});
});

describe("component titles", () => {
	it("leaves out the name of the library before or after the title", () => {
		const names = ["Acme UI", "ui.acme.dev"];
		expect(componentTitle("Image reveal | Acme UI", names)).toBe(
			"Image reveal"
		);
		expect(componentTitle("Dock \u2014 Acme UI | acme ui", names)).toBe("Dock");
		expect(componentTitle("ui.acme.dev - Dock theme", names)).toBe(
			"Dock theme"
		);
		expect(componentTitle("Tabs - Vertical", names)).toBe("Tabs - Vertical");
		// A library with one component of the same name.
		expect(componentTitle("Acme UI", names)).toBe("Acme UI");
	});

	it("takes no title that is no name", () => {
		expect(componentTitle("{{mediatitle}}")).toBeUndefined();
		expect(componentTitle("x".repeat(61))).toBeUndefined();
		expect(componentTitle(undefined)).toBeUndefined();
	});
});
