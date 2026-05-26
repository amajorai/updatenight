import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { env } from "@updatenight/env/server";
import type { LanguageModel } from "ai";

const CLAUDE_MODEL_ID = "claude-sonnet-4-6";
const GEMINI_MODEL_ID = "gemini-3.1-flash-lite";
const OAUTH_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

function getClaudeCodeToken(): string | null {
	try {
		const credPath = join(homedir(), ".claude", ".credentials.json");
		const raw = JSON.parse(readFileSync(credPath, "utf-8"));
		const oauth = raw?.claudeAiOauth;
		if (!oauth?.accessToken) {
			return null;
		}
		if (
			oauth.expiresAt &&
			Date.now() + OAUTH_EXPIRY_BUFFER_MS > oauth.expiresAt
		) {
			return null;
		}
		return oauth.accessToken as string;
	} catch {
		return null;
	}
}

export function getLanguageModel(): { model: LanguageModel; modelId: string } {
	if (env.ANTHROPIC_API_KEY) {
		const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_API_KEY });
		return { model: anthropic(CLAUDE_MODEL_ID), modelId: CLAUDE_MODEL_ID };
	}
	const oauthToken = getClaudeCodeToken();
	if (oauthToken) {
		// OAuth tokens require Bearer auth, not x-api-key
		const anthropic = createAnthropic({ authToken: oauthToken });
		return { model: anthropic(CLAUDE_MODEL_ID), modelId: CLAUDE_MODEL_ID };
	}
	const google = createGoogleGenerativeAI({
		apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
	});
	return { model: google(GEMINI_MODEL_ID), modelId: GEMINI_MODEL_ID };
}
