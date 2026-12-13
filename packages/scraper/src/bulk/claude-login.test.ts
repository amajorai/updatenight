import { afterAll, describe, expect, it } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import {
	aiBackendUsable,
	assertAiLogin,
	NoClaudeLoginError,
} from "./claude-login.ts";

// A config folder without a login, so the machine's own login is not seen.
const emptyDir = mkdtempSync(join(tmpdir(), "no-claude-login-"));
const noLogin = { CLAUDE_CONFIG_DIR: emptyDir };

afterAll(async () => {
	await removeTempFolder(emptyDir);
});

describe("AI login check", () => {
	it("lets the OpenCode backend run without a Claude login", () => {
		expect(() => assertAiLogin("opencode", noLogin)).not.toThrow();
		expect(aiBackendUsable("opencode", noLogin)).toBe(true);
	});

	it("still stops the Claude backend without a Claude login", () => {
		if (process.platform === "darwin") {
			return; // the keychain may hold the login there
		}
		expect(() => assertAiLogin("claude", noLogin)).toThrow(NoClaudeLoginError);
		expect(aiBackendUsable("claude", noLogin)).toBe(false);
	});

	it("lets the Claude backend run with a login", () => {
		const token = { CLAUDE_CODE_OAUTH_TOKEN: "token", ...noLogin };
		expect(() => assertAiLogin("claude", token)).not.toThrow();
		expect(aiBackendUsable("claude", token)).toBe(true);
	});
});
