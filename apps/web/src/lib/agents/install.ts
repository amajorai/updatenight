/**
 * How an agent gets installed: a fixed list of templates, each filled with one
 * checked value. A command or link never comes from an entry's stored text, so
 * nothing a scraped page says can end up in a reader's terminal.
 */

const HOST_LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const NAME = "[A-Za-z0-9][A-Za-z0-9._-]*";
/** A host and a path, without the scheme: the template adds "https://". */
const ADDRESS = new RegExp(
	`^${HOST_LABEL}(?:\\.${HOST_LABEL})*\\.[a-z]{2,}(?:/${NAME})*$`
);
/** "name", "@scope/name", with an optional "@version". */
const NPM_PACKAGE = new RegExp(`^(?:@${NAME}/)?${NAME}(?:@${NAME})?$`);
/** "name", or "owner/tap/name" for a formula outside Homebrew's own list. */
const BREW_NAME = new RegExp(`^(?:${NAME}/${NAME}/)?${NAME}$`);
const PYTHON_PACKAGE = new RegExp(`^${NAME}$`);
/** "Publisher.Name", as winget and the editor marketplaces write it. */
const DOTTED_ID = /^[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9][A-Za-z0-9-]*)+$/;

/** The only characters any value may hold, whatever its template. */
const SAFE_VALUE = /^[A-Za-z0-9._/@-]{1,120}$/;

interface InstallTemplate {
	build: (value: string) => string;
	/** "link" opens an app, "command" is copied into a terminal. */
	kind: "command" | "link";
	label: string;
	pattern: RegExp;
}

const TEMPLATES = {
	// Documented at https://code.visualstudio.com/docs/configure/command-line
	vscode: {
		kind: "link",
		label: "Open in VS Code",
		pattern: DOTTED_ID,
		build: (id) => `vscode:extension/${id}`,
	},
	// Published for Claude Code at https://code.claude.com/docs/en/vs-code
	cursor: {
		kind: "link",
		label: "Open in Cursor",
		pattern: DOTTED_ID,
		build: (id) => `cursor:extension/${id}`,
	},
	bash: {
		kind: "command",
		label: "macOS and Linux",
		pattern: ADDRESS,
		build: (address) => `curl -fsSL https://${address} | bash`,
	},
	sh: {
		kind: "command",
		label: "macOS and Linux",
		pattern: ADDRESS,
		build: (address) => `curl -fsSL https://${address} | sh`,
	},
	powershell: {
		kind: "command",
		label: "Windows PowerShell",
		pattern: ADDRESS,
		build: (address) => `irm https://${address} | iex`,
	},
	brew: {
		kind: "command",
		label: "Homebrew",
		pattern: BREW_NAME,
		build: (name) => `brew install ${name}`,
	},
	cask: {
		kind: "command",
		label: "Homebrew on macOS",
		pattern: BREW_NAME,
		build: (name) => `brew install --cask ${name}`,
	},
	winget: {
		kind: "command",
		label: "WinGet on Windows",
		pattern: DOTTED_ID,
		build: (id) => `winget install ${id}`,
	},
	npm: {
		kind: "command",
		label: "npm",
		pattern: NPM_PACKAGE,
		build: (name) => `npm install -g ${name}`,
	},
	bun: {
		kind: "command",
		label: "Bun",
		pattern: NPM_PACKAGE,
		build: (name) => `bun install -g ${name}`,
	},
	uv: {
		kind: "command",
		label: "uv",
		pattern: PYTHON_PACKAGE,
		build: (name) => `uv tool install ${name}`,
	},
	pipx: {
		kind: "command",
		label: "pipx",
		pattern: PYTHON_PACKAGE,
		build: (name) => `pipx install ${name}`,
	},
} satisfies Record<string, InstallTemplate>;

export type InstallVia = keyof typeof TEMPLATES;

/** One way to install an agent, ready to show. */
export interface InstallOption {
	kind: InstallTemplate["kind"];
	label: string;
	/** The whole command to copy, or the address the link opens. */
	text: string;
	via: InstallVia;
}

/** The command or link for one value, or null when the value is not clean. */
export function installOption(
	via: InstallVia,
	value: string,
	label?: string
): InstallOption | null {
	const template: InstallTemplate = TEMPLATES[via];
	if (
		!(SAFE_VALUE.test(value) && template.pattern.test(value)) ||
		value.includes("..")
	) {
		return null;
	}
	return {
		kind: template.kind,
		label: label ?? template.label,
		text: template.build(value),
		via,
	};
}

/** The ways that do nothing on Windows; Homebrew runs on macOS and Linux. */
const NOT_ON_WINDOWS: ReadonlySet<InstallVia> = new Set([
	"bash",
	"brew",
	"cask",
	"sh",
]);

/** True when none of an agent's ways to install it is one for Windows. */
export function lacksWindows(options: readonly InstallOption[]): boolean {
	return (
		options.length > 0 &&
		options.every((option) => NOT_ON_WINDOWS.has(option.via))
	);
}
