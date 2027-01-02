import { describe, expect, test } from "bun:test";
import { entryMetadata, entryPageTitle, entryTitle } from "./entry-metadata";
import { DESCRIPTION_MAX } from "./metadata";

describe("entryTitle", () => {
	test("tells a tool, a skill and an MCP server of one name apart", () => {
		expect(entryTitle("tool", "GitHub")).toBe("GitHub");
		expect(entryTitle("skill", "GitHub")).toBe("GitHub agent skill");
		expect(entryTitle("mcp", "GitHub")).toBe("GitHub MCP server");
	});

	test("does not repeat what the name says", () => {
		expect(entryTitle("mcp", "GitHub MCP")).toBe("GitHub MCP server");
		expect(entryTitle("mcp", "GitHub MCP Server")).toBe("GitHub MCP Server");
		expect(entryTitle("skill", "Skill Creator")).toBe("Skill Creator");
	});
});

describe("entryPageTitle", () => {
	test("says what the entry is, not only its name", () => {
		expect(
			entryPageTitle("tool", {
				name: "Zed",
				tagline: "A code editor for teams.",
			})
		).toBe("Zed: Code editor for teams");
		expect(
			entryPageTitle("mcp", { name: "GitHub", tagline: "Reads your issues" })
		).toBe("GitHub MCP server: Reads your issues");
	});

	test("is the plain name without a tagline that fits", () => {
		expect(entryPageTitle("tool", { name: "Zed", tagline: "" })).toBe("Zed");
		const long = "A".repeat(60);
		expect(
			entryPageTitle("tool", { name: long, tagline: "A code editor" })
		).toBe(long);
	});
});

describe("entryMetadata", () => {
	test("has the canonical and share card of the entry", () => {
		const data = entryMetadata("skill", {
			name: "PDF",
			slug: "pdf",
			tagline: "Reads PDF files.",
		});
		expect(data.alternates?.canonical).toBe("/skills/pdf");
		expect(data.description).toBe("Reads PDF files.");
		expect(data.twitter?.images).toEqual(["/og/skill/pdf"]);
		expect(data.robots).toEqual({ index: true, follow: true });
	});

	test("takes the description without a tagline, cut to fit", () => {
		const data = entryMetadata("tool", {
			description: "Builds things. ".repeat(40),
			name: "T",
			slug: "t",
			tagline: "",
		});
		expect(data.description?.startsWith("Builds things.")).toBe(true);
		expect(data.description?.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
	});
});
