import { describe, expect, test } from "bun:test";
import {
	AGENT_CLIENTS,
	agentPrompt,
	agentSetup,
	llmsTxtUrl,
	MCP_SERVER_NAME,
	mcpUrl,
} from "./agent-onboarding";

const URL_ = "https://api.updatenight.com/mcp";
const EM_DASH = "—";

describe("mcpUrl", () => {
	test("is the server's /mcp without a doubled slash", () => {
		expect(mcpUrl("https://api.updatenight.com/")).toBe(URL_);
		expect(mcpUrl("https://api.updatenight.com")).toBe(URL_);
	});

	test("falls back to the public API host", () => {
		expect(mcpUrl("")).toBe(URL_);
		expect(mcpUrl("  ")).toBe(URL_);
	});
});

describe("llmsTxtUrl", () => {
	test("is the site's /llms.txt without a doubled slash", () => {
		const llms = "https://app.updatenight.com/llms.txt";
		expect(llmsTxtUrl("https://app.updatenight.com")).toBe(llms);
		expect(llmsTxtUrl("https://app.updatenight.com/")).toBe(llms);
	});
});

describe("agentPrompt", () => {
	test("names the server and its address and says no key is needed", () => {
		const prompt = agentPrompt(URL_);
		expect(prompt).toContain(URL_);
		expect(prompt).toContain(MCP_SERVER_NAME);
		expect(prompt).toContain("no sign-in or API key");
		expect(prompt).not.toContain(EM_DASH);
	});
});

describe("agentSetup", () => {
	test("every client has a setup with the address in it", () => {
		for (const client of AGENT_CLIENTS) {
			const setup = agentSetup(client, URL_);
			expect(setup.text).toContain(URL_);
			expect(setup.where.length).toBeGreaterThan(0);
			expect(`${setup.text} ${setup.where}`).not.toContain(EM_DASH);
		}
	});

	test("Claude Code uses the HTTP transport", () => {
		expect(agentSetup("claude-code", URL_).text).toBe(
			`claude mcp add --transport http updatenight ${URL_}`
		);
	});

	test("the Cursor link carries the config as base64 JSON", () => {
		const href = agentSetup("cursor", URL_).install?.href ?? "";
		const link = new URL(href);
		expect(link.protocol).toBe("cursor:");
		expect(link.searchParams.get("name")).toBe("updatenight");
		const config = JSON.parse(atob(link.searchParams.get("config") ?? ""));
		expect(config).toEqual({ url: URL_ });
	});

	test("the VS Code link carries an HTTP server", () => {
		const href = agentSetup("vscode", URL_).install?.href ?? "";
		expect(href.startsWith("vscode:mcp/install?")).toBe(true);
		const config = JSON.parse(
			decodeURIComponent(href.slice("vscode:mcp/install?".length))
		);
		expect(config).toEqual({ name: "updatenight", type: "http", url: URL_ });
	});

	test("JSON setups parse", () => {
		for (const client of AGENT_CLIENTS) {
			const setup = agentSetup(client, URL_);
			if (setup.language === "json") {
				expect(() => JSON.parse(setup.text)).not.toThrow();
			}
		}
	});
});
