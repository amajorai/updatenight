import { tmpdir } from "node:os";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { ZodSchema } from "zod";
import {
	assertSubscriptionAuth,
	buildClaudeEnv,
	type ClaudeAccount,
	withClaudeAccount,
} from "./claude-accounts.ts";

export {
	ClaudeAuthError,
	ClaudeBillingError,
	ClaudeLimitError,
	claudeAccountCount,
	claudeCapacity,
	claudeLoginAvailable,
} from "./claude-accounts.ts";

/** Model for full extraction and analysis. Override with CLAUDE_EXTRACT_MODEL. */
export const CLAUDE_MODEL_ID =
	process.env.CLAUDE_EXTRACT_MODEL || "claude-sonnet-5-5";

/** Cheaper model for batched sorting work. Override with CLAUDE_TRIAGE_MODEL. */
export const CLAUDE_TRIAGE_MODEL_ID =
	process.env.CLAUDE_TRIAGE_MODEL || "claude-haiku-5-5";

const CODE_FENCE_START_RE = /^```(?:json)?\s*\n?/;
const CODE_FENCE_END_RE = /\n?```\s*$/;
const JSON_START_RE = /[{[]/;

export interface QueryUsage {
	inputTokens: number;
	outputTokens: number;
}

export interface QueryOptions {
	/** Model id. Defaults to CLAUDE_MODEL_ID. */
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

function stripCodeFences(text: string): string {
	return text
		.trim()
		.replace(CODE_FENCE_START_RE, "")
		.replace(CODE_FENCE_END_RE, "")
		.trim();
}

/**
 * Pulls the JSON value out of a model answer: tolerates code fences and a
 * sentence before or after the value.
 */
export function parseJsonAnswer(text: string): unknown {
	const stripped = stripCodeFences(text);
	try {
		return JSON.parse(stripped);
	} catch {
		const start = stripped.search(JSON_START_RE);
		const end = Math.max(stripped.lastIndexOf("}"), stripped.lastIndexOf("]"));
		if (start >= 0 && end > start) {
			return JSON.parse(stripped.slice(start, end + 1));
		}
		throw new Error("AI answer was not valid JSON");
	}
}

export async function queryObject<T>(
	prompt: string,
	systemPrompt: string,
	schema: ZodSchema<T>,
	timeoutMs: number,
	options: QueryOptions = {}
): Promise<{ object: T; usage: QueryUsage }> {
	const fullPrompt = `${prompt}\n\nIMPORTANT: Respond with ONLY valid JSON. No markdown code fences, no explanation text, just raw JSON.`;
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
