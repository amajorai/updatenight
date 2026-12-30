import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AGENT_SLUGS, agentInstallOptions } from "@/src/lib/agents/registry";
import { InstallOptions, installNote } from "./install-options";

const NO_WINDOWS = "There is no Windows command here.";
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

	it("says so when an agent has no way for Windows", () => {
		expect(markup("cursor-cli")).toContain("https://cursor.com/install | bash");
		expect(markup("cursor-cli")).toContain(NO_WINDOWS);
		for (const slug of ["grok-build", "kilo-code", "gemini-cli", "crush"]) {
			expect(markup(slug)).not.toContain(NO_WINDOWS);
		}
	});

	it("names a button or a command only when the agent has one", () => {
		const note = (slug: string) => installNote(agentInstallOptions(slug));
		expect(note("cursor-cli")).toBe(
			"A command is copied, and runs only when you paste it into your terminal."
		);
		expect(note("kilo-code")).toBe(
			"A button opens your editor, which asks before it installs."
		);
		expect(note("cline")).toBe(
			`Pick one. ${note("kilo-code")} ${note("cursor-cli")}`
		);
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
