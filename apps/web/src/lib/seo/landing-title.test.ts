import { describe, expect, test } from "bun:test";
import { categoryLandingTitle, categoryNoun } from "./landings";

const AGENTS = { name: "AI Agents", slug: "ai-agents" } as const;
const MCP = { name: "MCP", slug: "mcp" } as const;
const SKILLS = { name: "Agent Skills", slug: "agent-skills" } as const;
const DEV = { name: "Developer Tools", slug: "developer-tools" } as const;

describe("category title", () => {
	test("says it in the words people search", () => {
		const title = (kind: "mcp" | "skill" | "tool", category: typeof AGENTS) =>
			categoryLandingTitle({ category, count: 50, kind });
		expect(title("tool", AGENTS)).toBe("Best AI agent tools");
		expect(title("mcp", AGENTS)).toBe("Best MCP servers for AI agents");
		expect(title("skill", AGENTS)).toBe("Best agent skills for AI agents");
	});

	test("does not repeat a kind the category already names", () => {
		expect(categoryNoun("mcp", MCP)).toBe("MCP servers");
		expect(categoryNoun("skill", SKILLS)).toBe("agent skills");
		expect(categoryNoun("tool", DEV)).toBe("developer tools");
		expect(categoryNoun("skill", DEV)).toBe("agent skills for developers");
	});

	test("nothing is best of a handful", () => {
		expect(
			categoryLandingTitle({ category: AGENTS, count: 2, kind: "tool" })
		).toBe("AI agent tools");
	});
});
