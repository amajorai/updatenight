import { describe, expect, test } from "bun:test";
import { categoryLandingTitle } from "./landings";

const AGENTS = { name: "AI Agents", slug: "ai-agents" } as const;

describe("category title", () => {
	test("names the category and the kind", () => {
		expect(categoryLandingTitle({ kind: "tool", category: AGENTS })).toBe(
			"AI Agents tools"
		);
		expect(categoryLandingTitle({ kind: "mcp", category: AGENTS })).toBe(
			"AI Agents MCP servers"
		);
	});

	test("does not repeat a kind the category already names", () => {
		const mcp = { name: "MCP", slug: "mcp" } as const;
		const skills = { name: "Agent Skills", slug: "agent-skills" } as const;
		const dev = { name: "Developer Tools", slug: "developer-tools" } as const;
		expect(categoryLandingTitle({ kind: "mcp", category: mcp })).toBe(
			"MCP servers"
		);
		expect(categoryLandingTitle({ kind: "skill", category: skills })).toBe(
			"Agent Skills"
		);
		expect(categoryLandingTitle({ kind: "tool", category: dev })).toBe(
			"Developer Tools"
		);
		expect(categoryLandingTitle({ kind: "skill", category: dev })).toBe(
			"Developer Tools agent skills"
		);
	});
});
