/**
 * "Onboard your agent": what an AI agent needs to use Update Night. Today
 * that is the hosted MCP server (read only, no key). Each client's setup is
 * in the format of that client's own docs (Claude Code, Codex, Gemini CLI,
 * VS Code, Cursor, Windsurf, Claude connectors). For an agent without MCP
 * there is the site's llms.txt. Later channels (CLI, API keys, Skill) join
 * this list on the day each one works.
 */

const TRAILING_SLASHES = /\/+$/;
const DEFAULT_SERVER_URL = "https://api.updatenight.com";
export const MCP_SERVER_NAME = "updatenight";

/** The hosted MCP endpoint: the API server's /mcp. */
export function mcpUrl(
	serverUrl: string | undefined = process.env.NEXT_PUBLIC_SERVER_URL
): string {
	const origin = (serverUrl?.trim() || DEFAULT_SERVER_URL).replace(
		TRAILING_SLASHES,
		""
	);
	return `${origin}/mcp`;
}

/** The site's llms.txt: the map of the site for an agent that reads the web. */
export function llmsTxtUrl(siteUrl: string): string {
	return `${siteUrl.trim().replace(TRAILING_SLASHES, "")}/llms.txt`;
}

/** The prompt a person pastes into any agent so it sets itself up. */
export function agentPrompt(url: string): string {
	return [
		"Connect yourself to Update Night, the directory and news site for AI developer tools.",
		`Add its MCP server to your MCP settings: name "${MCP_SERVER_NAME}", transport streamable HTTP, URL ${url}. It is read only and needs no sign-in or API key.`,
		"Then list its tools to check it works, and from now on use it when I ask about AI dev tools, agent skills, MCP servers or AI dev news.",
	].join("\n");
}

/** What the hosted server lets an agent do, one line per tool group. */
export const AGENT_ABILITIES = [
	"Search the catalog of AI dev tools, agent skills and MCP servers, by kind, category and pricing",
	"Read any entry's details, pricing and install snippet",
	"Fetch an entry's installable files and integration plan",
	"List the catalog's categories",
	"Read the latest AI dev news, newest first",
] as const;

export const AGENT_CLIENTS = [
	"claude-code",
	"codex",
	"cursor",
	"vscode",
	"windsurf",
	"gemini",
	"claude",
] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

export interface AgentSetup {
	/** A one-click install link the client itself handles, when it has one. */
	install?: { href: string; label: string };
	label: string;
	/** Code block language, for display only. */
	language: "bash" | "json" | "text" | "toml";
	text: string;
	/** Where the text goes, in plain words. */
	where: string;
}

function json(value: unknown): string {
	return JSON.stringify(value, null, 2);
}

function base64(text: string): string {
	return btoa(text);
}

/** The setup for one client, with the endpoint filled in. */
export function agentSetup(client: AgentClient, url: string): AgentSetup {
	switch (client) {
		case "claude-code":
			return {
				label: "Claude Code",
				language: "bash",
				text: `claude mcp add --transport http ${MCP_SERVER_NAME} ${url}`,
				where:
					"Run this in your terminal. Add --scope user to use it in every project.",
			};
		case "codex":
			return {
				label: "Codex",
				language: "bash",
				text: `codex mcp add ${MCP_SERVER_NAME} --url ${url}`,
				where: `Run this in your terminal, or add [mcp_servers.${MCP_SERVER_NAME}] with url = "${url}" to ~/.codex/config.toml.`,
			};
		case "cursor":
			return {
				install: {
					href: `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_SERVER_NAME}&config=${encodeURIComponent(base64(JSON.stringify({ url })))}`,
					label: "Add to Cursor",
				},
				label: "Cursor",
				language: "json",
				text: json({ mcpServers: { [MCP_SERVER_NAME]: { url } } }),
				where: "Or add this to ~/.cursor/mcp.json.",
			};
		case "vscode":
			return {
				install: {
					href: `vscode:mcp/install?${encodeURIComponent(
						JSON.stringify({ name: MCP_SERVER_NAME, type: "http", url })
					)}`,
					label: "Add to VS Code",
				},
				label: "VS Code",
				language: "json",
				text: json({
					servers: { [MCP_SERVER_NAME]: { type: "http", url } },
				}),
				where:
					"Or open the command palette, run MCP: Open User Configuration and add this to mcp.json.",
			};
		case "windsurf":
			return {
				label: "Windsurf",
				language: "json",
				text: json({ mcpServers: { [MCP_SERVER_NAME]: { serverUrl: url } } }),
				where:
					"Open Windsurf's MCP settings, view the raw config (mcp_config.json) and add this.",
			};
		case "gemini":
			return {
				label: "Gemini CLI",
				language: "bash",
				text: `gemini mcp add --transport http ${MCP_SERVER_NAME} ${url}`,
				where: `Run this in your terminal, or add "${MCP_SERVER_NAME}": { "httpUrl": "${url}" } under mcpServers in ~/.gemini/settings.json.`,
			};
		case "claude":
			return {
				label: "Claude app",
				language: "text",
				text: url,
				where:
					"In Claude on the web or desktop: Customize, Connectors, Add, then Add custom connector. Paste this address, choose No sign-in and click Add.",
			};
		default:
			throw new Error(`Unknown agent client: ${client satisfies never}`);
	}
}
