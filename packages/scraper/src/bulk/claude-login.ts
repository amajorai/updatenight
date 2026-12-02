import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const CREDENTIALS_FILE = ".credentials.json";

export const NO_CLAUDE_LOGIN_MESSAGE =
	"AI processing runs on the operator machine with a Claude subscription login, or anywhere with AI_BACKEND=opencode";

export class NoClaudeLoginError extends Error {
	constructor() {
		super(NO_CLAUDE_LOGIN_MESSAGE);
		this.name = "NoClaudeLoginError";
	}
}

function hasCredentials(dir: string): boolean {
	return existsSync(join(dir, CREDENTIALS_FILE));
}

/**
 * Whether this machine has a Claude subscription login the account pool can
 * use. Checks only that a login file exists; it never opens one. Mirrors
 * the pool's discovery in packages/ai/src/claude-accounts.ts.
 */
export function hasClaudeLogin(
	source: Record<string, string | undefined> = process.env,
	home: string = homedir()
): boolean {
	if (source.CLAUDE_CODE_OAUTH_TOKEN) {
		return true;
	}
	const explicit = (source.CLAUDE_ACCOUNT_DIRS ?? "")
		.split(delimiter)
		.map((part) => part.trim())
		.filter(Boolean);
	if (explicit.some(hasCredentials)) {
		return true;
	}
	if (source.CLAUDE_ACCOUNTS_ROOT) {
		try {
			const root = source.CLAUDE_ACCOUNTS_ROOT;
			const found = readdirSync(root, { withFileTypes: true }).some(
				(entry) => entry.isDirectory() && hasCredentials(join(root, entry.name))
			);
			if (found) {
				return true;
			}
		} catch {
			// unreadable root: fall through to the default login
		}
	}
	const defaultDir = source.CLAUDE_CONFIG_DIR || join(home, ".claude");
	if (hasCredentials(defaultDir)) {
		return true;
	}
	// macOS keeps the default login in the keychain, not in a file.
	return (
		process.platform === "darwin" && existsSync(join(home, ".claude.json"))
	);
}

/** Throws at once, with one clear message, when no login is available. */
export function assertClaudeLogin(
	source: Record<string, string | undefined> = process.env
): void {
	if (!hasClaudeLogin(source)) {
		throw new NoClaudeLoginError();
	}
}

/**
 * The login check of a stage that asks the model. Only the Claude backend
 * runs on a login of this machine; the OpenCode backend needs none.
 */
export function assertAiLogin(
	backend: "claude" | "opencode",
	source: Record<string, string | undefined> = process.env
): void {
	if (backend === "claude") {
		assertClaudeLogin(source);
	}
}

/** Whether the selected AI backend can run here: OpenCode, or a Claude login. */
export function aiBackendUsable(
	backend: "claude" | "opencode",
	source: Record<string, string | undefined> = process.env
): boolean {
	return backend === "opencode" || hasClaudeLogin(source);
}
