import { homedir } from "node:os";
import { scanClaudeCode } from "./claude-code.ts";
import { scanCodex } from "./codex.ts";
import type { UsageEvent } from "./event.ts";
import { scanGeminiCli } from "./gemini-cli.ts";

/**
 * Every request in the local logs of Claude Code, Codex and Gemini CLI since
 * `sinceMs`. Only token counts, model ids, times and the last part of the
 * working folder's name leave this function.
 */
export const scanUsage = async (
	sinceMs: number,
	home: string = homedir(),
): Promise<UsageEvent[]> => {
	const lists = await Promise.all([
		scanClaudeCode(home, sinceMs),
		scanCodex(home, sinceMs),
		scanGeminiCli(home, sinceMs),
	]);
	return lists.flat();
};
