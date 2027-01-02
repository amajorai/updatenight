import { describe, expect, test } from "bun:test";
import { entryDescription, entrySummary, whatItIs } from "./entry-words";

describe("whatItIs", () => {
	test("says the tagline without its article and its full stop", () => {
		expect(whatItIs("Zed", "A code editor for teams.", 50)).toBe(
			"Code editor for teams"
		);
		expect(whatItIs("Zed", "Zed is a code editor for teams", 50)).toBe(
			"Code editor for teams"
		);
		expect(whatItIs("Zed", "Zed: a code editor", 50)).toBe("Code editor");
	});

	test("stops where a clause does", () => {
		expect(
			whatItIs(
				"Jan",
				"Open source chat app for running models on your own computer, without the cloud",
				30
			)
		).toBe("Open source chat app");
	});

	test("is empty when no part fits or says enough", () => {
		expect(whatItIs("X", "Supercalifragilistic developer platform", 20)).toBe(
			""
		);
		expect(whatItIs("X", "Chat", 50)).toBe("");
		expect(whatItIs("X", "", 50)).toBe("");
		expect(whatItIs("Local Model Runner", "Local Model Runner", 50)).toBe("");
	});

	test("keeps names as they are written", () => {
		expect(whatItIs("X", "macOS menu bar for your agents", 50)).toBe(
			"macOS menu bar for your agents"
		);
	});
});

describe("entryDescription", () => {
	const entry = {
		brand: { name: "Zed Industries" },
		github: { stars: 52_000 },
		name: "Zed",
		pricing: "open-source",
		tagline: "A code editor for teams",
	};

	test("adds the facts that fit", () => {
		expect(entryDescription(entry, 160)).toBe(
			"A code editor for teams. Open source, 52,000 GitHub stars, by Zed Industries."
		);
		expect(entryDescription(entry, 65)).toBe(
			"A code editor for teams. Open source, 52,000 GitHub stars."
		);
		expect(entryDescription(entry, 30)).toBe("A code editor for teams");
	});

	test("adds nothing that is not known", () => {
		expect(
			entryDescription(
				{ name: "Zed", pricing: "unknown", tagline: "A code editor." },
				160
			)
		).toBe("A code editor.");
	});
});

describe("entrySummary", () => {
	test("states the kind, the price, the stars and the date", () => {
		expect(
			entrySummary(
				"tool",
				{
					brand: { name: "Zed Industries" },
					categories: ["Developer Tools", "Coding Assistants"],
					github: { stars: 52_000 },
					name: "Zed",
					pricing: "open-source",
					publishedAt: "2026-12-12T08:00:00.000Z",
				},
				["Helix", "Vim"]
			)
		).toBe(
			"Zed is a tool by Zed Industries, listed under Developer Tools and Coding Assistants. It is open source and has 52,000 GitHub stars. It has been on Update Night since 12 Dec 2026. The closest to it here: Helix and Vim."
		);
	});

	test("leaves out what is not known", () => {
		expect(entrySummary("mcp", { name: "Files" })).toBe(
			"Files is an MCP server."
		);
	});
});
