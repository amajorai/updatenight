import { describe, expect, it } from "bun:test";
import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import {
	buildCatalogCartPrompt,
	type CatalogCartItem,
	createCatalogCartItem,
	parseCatalogCartState,
	serializeCatalogCartState,
} from "./catalog-cart";

const tool = createCatalogCartItem({
	href: "/tools/astro",
	id: "tool:astro",
	kind: "tool",
	name: "Astro",
	tagline: "A web framework",
});

describe("catalog cart state", () => {
	it("round trips all catalog item kinds and their selection state", () => {
		const exampleHrefs = {
			component: "/libraries/example/button",
			"component-library": "/libraries/example",
			mcp: "/mcp/example",
			skill: "/skills/example",
			tool: "/tools/example",
		} satisfies Record<CatalogEntryKind, string>;
		const items = CATALOG_ENTRY_KINDS.map((kind) =>
			createCatalogCartItem({
				href: exampleHrefs[kind],
				id: `${kind}:example`,
				kind,
				name: `${kind} example`,
				tagline: "Example catalog item",
			})
		);
		const state = {
			items: items.map((item) =>
				item.kind === "component" ? { ...item, selected: false } : item
			),
			projectInstructions: "Use the existing theme.",
			projectInstructionsEnabled: true,
		};

		expect(parseCatalogCartState(serializeCatalogCartState(state))).toEqual(
			state
		);
	});

	it("returns an empty cart for malformed or unsafe stored data", () => {
		expect(parseCatalogCartState("not json").items).toEqual([]);
		expect(
			parseCatalogCartState(
				JSON.stringify({
					version: 1,
					items: [{ ...tool, href: "javascript:alert(1)" }],
					projectInstructions: "",
					projectInstructionsEnabled: false,
				})
			).items
		).toEqual([]);
	});
});

describe("buildCatalogCartPrompt", () => {
	it("includes only selected items and their instructions", () => {
		const selected: CatalogCartItem = {
			...tool,
			instructions: "Use the current app's button styles.",
		};
		const unchecked: CatalogCartItem = {
			...createCatalogCartItem({
				href: "/mcp/demo-server",
				id: "mcp:demo-server",
				kind: "mcp",
				name: "Demo server",
				tagline: "An MCP server",
			}),
			selected: false,
		};
		const prompt = buildCatalogCartPrompt({
			items: [selected, unchecked],
			projectInstructions: "Use TypeScript.",
			siteUrl: "https://updatenight.com",
		});

		expect(prompt).toContain(
			"Tool: Astro (https://updatenight.com/tools/astro)"
		);
		expect(prompt).toContain("Use TypeScript.");
		expect(prompt).toContain("Use the current app's button styles.");
		expect(prompt).not.toContain("Demo server");
	});

	it("returns an empty prompt when no items are selected", () => {
		const prompt = buildCatalogCartPrompt({
			items: [{ ...tool, selected: false }],
			siteUrl: "https://updatenight.com",
		});

		expect(prompt).toBe("");
	});
});
