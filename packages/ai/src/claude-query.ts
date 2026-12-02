import { tmpdir } from "node:os";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { ZodSchema } from "zod";
import { resolveAiBackend } from "./ai-backend.ts";
import {
	assertSubscriptionAuth,
	buildClaudeEnv,
	type ClaudeAccount,
	withClaudeAccount,
} from "./claude-accounts.ts";
import { JSON_ONLY_INSTRUCTION, parseJsonAnswer } from "./json-answer.ts";
import { queryObjectOpenCode } from "./opencode-query.ts";

export {
	AiBackendConfigError,
	aiLimitRetryAt,
	aiModelId,
	OpenCodeLimitError,
	resolveAiBackend,
} from "./ai-backend.ts";
export {
	ClaudeAuthError,
	ClaudeBillingError,
	ClaudeLimitError,
	claudeAccountCount,
	claudeCapacity,
	claudeLoginAvailable,
} from "./claude-accounts.ts";
export { parseJsonAnswer } from "./json-answer.ts";

/** Model for full extraction and analysis. Override with CLAUDE_EXTRACT_MODEL. */
export const CLAUDE_MODEL_ID =
	process.env.CLAUDE_EXTRACT_MODEL || "claude-sonnet-5-5";

/** Cheaper model for batched sorting work. Override with CLAUDE_TRIAGE_MODEL. */
export const CLAUDE_TRIAGE_MODEL_ID =
	process.env.CLAUDE_TRIAGE_MODEL || "claude-haiku-5-5";

export interface QueryUsage {
	inputTokens: number;
	outputTokens: number;
}

export interface QueryOptions {
	/**
	 * Claude model id. Defaults to CLAUDE_MODEL_ID. The OpenCode backend
	 * ignores it and always asks AI_MODEL.
	 */
	model?: string;
}

async function runOnAccount(
	account: ClaudeAccount,
	prompt: string,
	systemPrompt: string,
	model: string,
	timeoutMs: number
): Promise<{ text: string; usage: QueryUsage }> {
	let resultText = "";
	let usage: QueryUsage = { inputTokens: 0, outputTokens: 0 };

	// Aborting ends the Claude process, so a timed out call leaves nothing behind.
	const abortController = new AbortController();
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		abortController.abort();
	}, timeoutMs);

	try {
		for await (const message of query({
			prompt,
			options: {
				abortController,
				cwd: tmpdir(),
				env: buildClaudeEnv(account),
				maxTurns: 1,
				// The login's own connectors must never load: the model reads
				// untrusted page text and gets no tools at all. This also removes
				// about 25k tokens and 10 s of fixed cost from every call.
				mcpServers: {},
				model,
				persistSession: false,
				settingSources: [],
				strictMcpConfig: true,
				stderr: (data: string) => {
					console.error("[ai] claude-agent stderr:", data.trim());
				},
				systemPrompt,
				tools: [],
			},
		})) {
			if (message.type === "system" && message.subtype === "init") {
				assertSubscriptionAuth(message.apiKeySource);
				continue;
			}
			if (message.type !== "result") {
				continue;
			}
			if (message.subtype === "success") {
				resultText = message.result;
				usage = {
					inputTokens:
						message.usage.input_tokens +
						(message.usage.cache_read_input_tokens ?? 0),
					outputTokens: message.usage.output_tokens,
				};
			} else {
				const errors =
					"errors" in message && Array.isArray(message.errors)
						? (message.errors as string[]).join(", ")
						: message.subtype;
				throw new Error(`AI query failed (${message.subtype}): ${errors}`);
			}
		}
	} catch (err) {
		if (timedOut) {
			throw new Error(`Timeout after ${timeoutMs}ms`);
		}
		throw err;
	} finally {
		clearTimeout(timer);
	}

	return { text: resultText, usage };
}

function runQuery(
	prompt: string,
	systemPrompt: string,
	timeoutMs: number,
	options: QueryOptions
): Promise<{ text: string; usage: QueryUsage }> {
	const model = options.model ?? CLAUDE_MODEL_ID;
	return withClaudeAccount((account) =>
		runOnAccount(account, prompt, systemPrompt, model, timeoutMs)
	);
}

/**
 * One structured answer, checked against `schema`. The backend is chosen by
 * AI_BACKEND (see ai-backend.ts): Claude subscription logins by default, or
 * OpenCode, where AI_MODEL answers whatever `options.model` names.
 */
export async function queryObject<T>(
	prompt: string,
	systemPrompt: string,
	schema: ZodSchema<T>,
	timeoutMs: number,
	options: QueryOptions = {}
): Promise<{ object: T; usage: QueryUsage }> {
	const backend = resolveAiBackend();
	if (backend.kind === "opencode") {
		return await queryObjectOpenCode(
			backend,
			prompt,
			systemPrompt,
			schema,
			timeoutMs
		);
	}
	return await queryObjectClaude(
		prompt,
		systemPrompt,
		schema,
		timeoutMs,
		options
	);
}

async function queryObjectClaude<T>(
	prompt: string,
	systemPrompt: string,
	schema: ZodSchema<T>,
	timeoutMs: number,
	options: QueryOptions
): Promise<{ object: T; usage: QueryUsage }> {
	const fullPrompt = `${prompt}\n\n${JSON_ONLY_INSTRUCTION}`;
	const { text, usage } = await runQuery(
		fullPrompt,
		systemPrompt,
		timeoutMs,
		options
	);
	const object = schema.parse(parseJsonAnswer(text));
	return { object, usage };
}

export function queryText(
	prompt: string,
	systemPrompt: string,
	timeoutMs: number,
	options: QueryOptions = {}
): Promise<{ text: string; usage: QueryUsage }> {
	return runQuery(prompt, systemPrompt, timeoutMs, options);
}
