import { type InstallOption, type InstallVia, installOption } from "./install";

/** A template, the value that fills it, and a label when the usual one is off. */
type InstallMethod = readonly [via: InstallVia, value: string, label?: string];

/**
 * The agents of the directory: the slug of each one's tool entry and the ways
 * its own docs or repository say to install it, checked by hand in December
 * 2026. An entry is an agent only when it is listed here, so a new one shows
 * once somebody has read its install page. Editor links come first.
 */
export const AGENTS: Record<string, readonly InstallMethod[]> = {
	"claude-code-kb8wfi": [
		["vscode", "anthropic.claude-code"],
		["cursor", "anthropic.claude-code"],
		["bash", "claude.ai/install.sh"],
		["powershell", "claude.ai/install.ps1"],
		["cask", "claude-code"],
		["winget", "Anthropic.ClaudeCode"],
		["npm", "@anthropic-ai/claude-code"],
	],
	"codex-cli": [
		["vscode", "openai.chatgpt"],
		["sh", "chatgpt.com/codex/install.sh"],
		["powershell", "chatgpt.com/codex/install.ps1"],
		["cask", "codex"],
		["npm", "@openai/codex"],
	],
	// Homebrew switched its formula off in December 2026.
	"gemini-cli": [["npm", "@google/gemini-cli"]],
	"opencode-qjlq0q": [
		["bash", "opencode.ai/v2/install"],
		["brew", "anomalyco/tap/opencode-v2"],
		["npm", "@opencode/cli@latest"],
	],
	"github-copilot-cli": [
		["bash", "gh.io/copilot-install"],
		["cask", "copilot-cli"],
		["winget", "GitHub.Copilot"],
		["npm", "@github/copilot"],
	],
	// Its Windows command has a query in the address, which no template takes.
	"cursor-cli": [["bash", "cursor.com/install"]],
	"grok-build": [
		["bash", "x.ai/cli/unified/install.sh"],
		["powershell", "x.ai/cli/unified/install.ps1"],
	],
	cline: [
		["vscode", "saoudrizwan.claude-dev"],
		["npm", "cline"],
	],
	aider: [
		["sh", "aider.chat/install.sh"],
		["pipx", "aider-chat"],
	],
	amp: [["bash", "ampcode.com/install.sh"]],
	"kilo-code": [["vscode", "kilocode.kilo-code"]],
	"kilo-code-cli": [
		["bash", "kilo.ai/cli/install"],
		["brew", "Kilo-Org/tap/kilo"],
		["npm", "@kilocode/cli"],
	],
	crush: [
		["brew", "charmbracelet/tap/crush"],
		["winget", "charmbracelet.crush"],
		["npm", "@charmland/crush"],
	],
	"goose-grgqhy": [
		[
			"bash",
			"github.com/aaif-goose/goose/releases/download/stable/download_cli.sh",
		],
		["brew", "block-goose-cli"],
		["cask", "block-goose", "Desktop app, Homebrew on macOS"],
	],
	"auggie-cli": [["npm", "@augmentcode/auggie"]],
	junie: [
		["bash", "junie.jetbrains.com/install.sh"],
		["powershell", "junie.jetbrains.com/install.ps1"],
	],
	"open-interpreter": [
		["sh", "www.openinterpreter.com/install"],
		["powershell", "www.openinterpreter.com/install.ps1"],
	],
	"mistral-vibe": [["bash", "mistral.ai/vibe/install.sh"]],
	"oh-my-pi-f2htaz": [
		["sh", "omp.sh/install"],
		["powershell", "omp.sh/install.ps1"],
		["brew", "can1357/tap/omp"],
		["bun", "@oh-my-pi/pi-coding-agent"],
	],
	freebuff: [["npm", "freebuff"]],
	gptme: [
		["pipx", "gptme"],
		["uv", "gptme"],
	],
	octofriend: [["npm", "octofriend"]],
	"grok-cli": [
		[
			"bash",
			"raw.githubusercontent.com/superagent-ai/grok-cli/main/install.sh",
		],
	],
	"minimax-code": [
		["bash", "filecdn.minimax.chat/public/install.sh"],
		["powershell", "filecdn.minimax.chat/public/install.ps1"],
	],
	tau: [
		["sh", "twotimespi.dev/install.sh"],
		["powershell", "twotimespi.dev/install.ps1"],
		["uv", "tau"],
		["pipx", "tau"],
	],
	zed: [
		["sh", "zed.dev/install.sh", "Linux"],
		["cask", "zed"],
		["winget", "ZedIndustries.Zed"],
	],
	openclaw: [
		["bash", "openclaw.ai/install.sh"],
		["powershell", "openclaw.ai/install.ps1"],
	],
	nanobot: [
		["sh", "raw.githubusercontent.com/HKUDS/nanobot/main/scripts/install.sh"],
		[
			"powershell",
			"raw.githubusercontent.com/HKUDS/nanobot/main/scripts/install.ps1",
		],
		["uv", "nanobot-ai"],
	],
	zeroclaw: [
		[
			"sh",
			"raw.githubusercontent.com/zeroclaw-labs/zeroclaw/master/install.sh",
		],
	],
	ryu: [
		["sh", "raw.githubusercontent.com/ryuhq/ryu/main/install.sh"],
		["powershell", "raw.githubusercontent.com/ryuhq/ryu/main/install.ps1"],
	],
	janus: [["npm", "@janus-sh/janus"]],
	pi: [
		["sh", "pi.dev/install.sh"],
		["powershell", "pi.dev/install.ps1"],
	],
	"hermes-agent": [
		["bash", "hermesagent.com/install.sh"],
		["powershell", "hermesagent.com/install.ps1"],
	],
	"letta-code": [["npm", "@letta-ai/letta-code"]],
	omo: [
		["bash", "get.omo.dev/install.sh"],
		["powershell", "get.omo.dev/install.ps1"],
	],
	"openclaude-kkxiib": [["npm", "@twigpine/openclaude"]],
	aster: [["sh", "withaster.dev/install"]],
	openfang: [
		["sh", "openfang.sh/install"],
		["powershell", "openfang.sh/install.ps1"],
	],
	"agent-zero": [
		["bash", "bash.agent-zero.ai"],
		["powershell", "ps.agent-zero.ai"],
	],
};

/** The slugs of the agents, for the list API. */
export const AGENT_SLUGS: readonly string[] = Object.keys(AGENTS);

export function isAgentSlug(slug: string): boolean {
	return Object.hasOwn(AGENTS, slug);
}

/** The page of an agent: its entry with the ways to install it. */
export function agentPath(slug: string): string {
	return `/agents/${encodeURIComponent(slug)}`;
}

/** The ways to install an agent; none for an entry that is not one. */
export function agentInstallOptions(slug: string): InstallOption[] {
	if (!isAgentSlug(slug)) {
		return [];
	}
	return (AGENTS[slug] ?? []).flatMap(
		([via, value, label]) => installOption(via, value, label) ?? []
	);
}
