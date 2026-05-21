import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import type { LanguageModel } from "ai";

const CLAUDE_MODEL_ID = "claude-sonnet-4-6";
const GEMINI_MODEL_ID = "gemini-3.1-flash-lite";

function getClaudeCodeToken(): string | null {
	try {
		const credPath = join(homedir(), ".claude", ".credentials.json");
		const raw = JSON.parse(readFileSync(credPath, "utf-8"));
		const oauth = raw?.claudeAiOauth;
		if (!oauth?.accessToken) {
			return null;
		}
		if (oauth.expiresAt && Date.now() > oauth.expiresAt) {
			return null;
		}
		return oauth.accessToken as string;
	} catch {
		return null;
	}
}

export function getLanguageModel(): { model: LanguageModel; modelId: string } {
	const claudeToken = env.ANTHROPIC_API_KEY ?? getClaudeCodeToken();
	if (claudeToken) {
		const anthropic = createAnthropic({ apiKey: claudeToken });
		return { model: anthropic(CLAUDE_MODEL_ID), modelId: CLAUDE_MODEL_ID };
	}
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});
	return { model: google(GEMINI_MODEL_ID), modelId: GEMINI_MODEL_ID };
}
