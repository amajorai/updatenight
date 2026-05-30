import { tmpdir } from "node:os";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { ZodSchema } from "zod";

export const CLAUDE_MODEL_ID = "claude-sonnet-4-6";

const CODE_FENCE_START_RE = /^```(?:json)?\s*\n?/;
const CODE_FENCE_END_RE = /\n?```\s*$/;

interface QueryUsage {
	inputTokens: number;
	outputTokens: number;
}

async function runQuery(
	prompt: string,
	systemPrompt: string
): Promise<{ text: string; usage: QueryUsage }> {
	let resultText = "";
	let usage: QueryUsage = { inputTokens: 0, outputTokens: 0 };

	for await (const message of query({
		prompt,
		options: {
			cwd: tmpdir(),
			model: CLAUDE_MODEL_ID,
			systemPrompt,
			tools: [],
			maxTurns: 1,
			settingSources: [],
			persistSession: false,
			stderr: (data: string) => {
				console.error("[ai] claude-agent stderr:", data.trim());
			},
		},
	})) {
		if (message.type === "result") {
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
	}

	return { text: resultText, usage };
}

function stripCodeFences(text: string): string {
	return text
		.replace(CODE_FENCE_START_RE, "")
		.replace(CODE_FENCE_END_RE, "")
		.trim();
}

export async function queryObject<T>(
	prompt: string,
	systemPrompt: string,
	schema: ZodSchema<T>,
	timeoutMs: number
): Promise<{ object: T; usage: QueryUsage }> {
	const fullPrompt = `${prompt}\n\nIMPORTANT: Respond with ONLY a valid JSON object. No markdown code fences, no explanation text, just raw JSON.`;

	let timeoutId!: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timeoutId = setTimeout(
			() => reject(new Error(`Timeout after ${timeoutMs}ms`)),
			timeoutMs
		);
	});

	try {
		const { text, usage } = await Promise.race([
			runQuery(fullPrompt, systemPrompt),
			timeout,
		]);
		const object = schema.parse(JSON.parse(stripCodeFences(text)));
		return { object, usage };
	} finally {
		clearTimeout(timeoutId);
	}
}

export async function queryText(
	prompt: string,
	systemPrompt: string,
	timeoutMs: number
): Promise<{ text: string; usage: QueryUsage }> {
	let timeoutId!: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timeoutId = setTimeout(
			() => reject(new Error(`Timeout after ${timeoutMs}ms`)),
			timeoutMs
		);
	});

	try {
		return await Promise.race([runQuery(prompt, systemPrompt), timeout]);
	} finally {
		clearTimeout(timeoutId);
	}
}
