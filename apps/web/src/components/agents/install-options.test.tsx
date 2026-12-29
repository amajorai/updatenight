import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AGENT_SLUGS, agentInstallOptions } from "@/src/lib/agents/registry";
import { InstallOptions } from "./install-options";

const LINK = /href="([^"]*)"/g;

function markup(slug: string): string {
	return renderToStaticMarkup(
		<InstallOptions name="An agent" options={agentInstallOptions(slug)} />
	);
}

describe("InstallOptions", () => {
	it("shows the whole command and a button that copies it", () => {
		const html = markup("codex-cli");
		expect(html).toContain("npm install -g @openai/codex");
		expect(html).toContain(
			"curl -fsSL https://chatgpt.com/codex/install.sh | sh"
		);
		expect(html).toContain('aria-label="Copy the npm command for An agent"');
	});

	it("links only to the known editors", () => {
		const links = AGENT_SLUGS.flatMap((slug) =>
			[...markup(slug).matchAll(LINK)].map((match) => match[1])
		);
		expect(links.sort()).toEqual([
			"cursor:extension/anthropic.claude-code",
			"vscode:extension/anthropic.claude-code",
			"vscode:extension/kilocode.kilo-code",
			"vscode:extension/openai.chatgpt",
			"vscode:extension/saoudrizwan.claude-dev",
		]);
	});
});
