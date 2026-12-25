import { randomUUID } from "node:crypto";
import { type ZodSchema, z } from "zod";
import { type AiBackend, OpenCodeLimitError } from "./ai-backend.ts";
import type { QueryUsage } from "./claude-query.ts";
import { JSON_ONLY_INSTRUCTION, parseJsonAnswer } from "./json-answer.ts";
import { OpenCodeStatusError, postOpenCode } from "./opencode-client.ts";

/**
 * queryObject on the OpenCode backend: one OpenAI style chat completion with
 * structured output, checked against the caller's schema. An answer that is
 * not JSON or misses the schema is asked again with the error, a bounded
 * number of times, then the call fails with the last error.
 */

/** Answers asked in all when an answer is not JSON or misses the schema. */
export const OPENCODE_ANSWER_ATTEMPTS = 3;
/** Tries of one request when OpenCode answers 429 or a 5xx status. */
const HTTP_ATTEMPTS = 4;
const RETRY_BASE_MS = 2000;
/** Rest after a 429 on every try when OpenCode sends no Retry-After. */
const LIMIT_REST_MS = 30 * 60 * 1000;
/** Longest part of a refused answer sent back to the model. */
const MAX_ECHO_CHARS = 20_000;
const MAX_ISSUES = 10;
/** Most keys of a refused answer named in the reason, and their length. */
const MAX_KEYS = 12;
const MAX_KEY_CHARS = 40;
const KEY_NOISE = /[^\w.-]+/g;

type OpenCodeBackend = Extract<AiBackend, { kind: "opencode" }>;

interface ChatMessage {
	content: string;
	role: "assistant" | "system" | "user";
}

interface Completion {
	finishReason: string;
	text: string;
	usage: QueryUsage;
}

type Checked<T> = { object: T; ok: true } | { ok: false; reason: string };

export interface OpenCodeQueryOptions {
	/** Test seam: the wait before an HTTP retry. */
	retryBaseMs?: number;
}

/**
 * The response_format for a schema: a JSON Schema of what the model writes
 * (the schema's input side) for an object, JSON mode for a schema that
 * accepts anything (the stages that check the answer themselves), and none
 * for any other shape, which the prompt then asks for.
 */
export function responseFormatFor(
	schema: ZodSchema<unknown>
): Record<string, unknown> | undefined {
	let json: Record<string, unknown>;
	try {
		json = z.toJSONSchema(schema, {
			io: "input",
			unrepresentable: "any",
		}) as Record<string, unknown>;
	} catch {
		return { type: "json_object" };
	}
	const { $schema: _dialect, ...rest } = json;
	if (rest.type === "object") {
		return {
			type: "json_schema",
			json_schema: { name: "answer", strict: false, schema: rest },
		};
	}
	return rest.type === undefined ? { type: "json_object" } : undefined;
}

function tokens(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function readCompletion(payload: unknown): Completion {
	const answer = payload as {
		choices?: Array<{
			finish_reason?: unknown;
			message?: { content?: unknown };
		}>;
		usage?: { completion_tokens?: unknown; prompt_tokens?: unknown };
	} | null;
	const choice = answer?.choices?.[0];
	const content = choice?.message?.content;
	return {
		finishReason:
			typeof choice?.finish_reason === "string" ? choice.finish_reason : "",
		text: typeof content === "string" ? content : "",
		usage: {
			inputTokens: tokens(answer?.usage?.prompt_tokens),
			outputTokens: tokens(answer?.usage?.completion_tokens),
		},
	};
}

function describeIssues(error: z.ZodError): string {
	return error.issues
		.slice(0, MAX_ISSUES)
		.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
		.join("; ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * What an answer looks like from outside: the names of its top level keys,
 * never a value, so a log line and a retry can say what came instead.
 */
function describeShape(value: unknown): string {
	if (Array.isArray(value)) {
		return `a list of ${value.length}`;
	}
	if (!isRecord(value)) {
		return value === null ? "null" : `a ${typeof value}`;
	}
	const keys = Object.keys(value)
		.slice(0, MAX_KEYS)
		.map((key) => key.replace(KEY_NOISE, "_").slice(0, MAX_KEY_CHARS));
	return keys.length > 0
		? `an object with the keys ${keys.join(", ")}`
		: "an empty object";
}

/** The answer inside a wrapper: `{"entry": {...}}` or `[{...}]`, else null. */
function unwrapAnswer(value: unknown): Record<string, unknown> | null {
	const inside =
		Array.isArray(value) || isRecord(value) ? Object.values(value) : [];
	const [only] = inside;
	return inside.length === 1 && isRecord(only) ? only : null;
}

export function checkAnswer<T>(
	completion: Completion,
	schema: ZodSchema<T>
): Checked<T> {
	if (!completion.text.trim()) {
		return { ok: false, reason: "The answer was empty." };
	}
	let value: unknown;
	try {
		value = parseJsonAnswer(completion.text);
	} catch {
		const cut =
			completion.finishReason === "length"
				? " It was cut off at the output limit."
				: "";
		return { ok: false, reason: `The answer was not valid JSON.${cut}` };
	}
	const parsed = schema.safeParse(value);
	if (parsed.success) {
		return { ok: true, object: parsed.data };
	}
	const inner = unwrapAnswer(value);
	const unwrapped = inner ? schema.safeParse(inner) : null;
	if (unwrapped?.success) {
		return { ok: true, object: unwrapped.data };
	}
	return {
		ok: false,
		reason: `The JSON does not match the required shape: ${describeIssues(parsed.error)}. It was ${describeShape(value)}.`,
	};
}

function retryPrompt(reason: string): string {
	return `Your previous answer could not be used. ${reason}\nAnswer the same request again. ${JSON_ONLY_INSTRUCTION}`;
}

/** A 429 on every try stops the stage; a refused key says so plainly. */
function explain(error: unknown): unknown {
	if (!(error instanceof OpenCodeStatusError)) {
		return error;
	}
	if (error.status === 429) {
		return new OpenCodeLimitError(
			new Date(Date.now() + (error.retryAfterMs ?? LIMIT_REST_MS))
		);
	}
	if (error.status === 401 || error.status === 403) {
		return new Error(
			`OpenCode refused OPENCODE_API_KEY (status ${error.status}): the key is wrong, expired or not on the Go plan.`
		);
	}
	return error;
}

export async function queryObjectOpenCode<T>(
	backend: OpenCodeBackend,
	prompt: string,
	systemPrompt: string,
	schema: ZodSchema<T>,
	timeoutMs: number,
	options: OpenCodeQueryOptions = {}
): Promise<{ object: T; usage: QueryUsage }> {
	const messages: ChatMessage[] = [
		{ role: "system", content: systemPrompt },
		{ role: "user", content: `${prompt}\n\n${JSON_ONLY_INSTRUCTION}` },
	];
	const responseFormat = responseFormatFor(schema);
	// Go routes and caches by session: one per call, kept over its retries.
	const session = `updatenight-${randomUUID()}`;
	const usage: QueryUsage = { inputTokens: 0, outputTokens: 0 };
	const abort = new AbortController();
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		abort.abort();
	}, timeoutMs);
	let reason = "";
	try {
		for (let attempt = 1; attempt <= OPENCODE_ANSWER_ATTEMPTS; attempt++) {
			const completion = readCompletion(
				await postOpenCode({
					attempts: HTTP_ATTEMPTS,
					body: {
						model: backend.model,
						messages,
						stream: false,
						...(responseFormat ? { response_format: responseFormat } : {}),
					},
					connection: backend,
					errorLabel: "OpenCode chat",
					headers: { "x-opencode-session": session },
					path: "/chat/completions",
					retryBaseMs: options.retryBaseMs ?? RETRY_BASE_MS,
					signal: () => abort.signal,
				})
			);
			usage.inputTokens += completion.usage.inputTokens;
			usage.outputTokens += completion.usage.outputTokens;
			const checked = checkAnswer(completion, schema);
			if (checked.ok) {
				return { object: checked.object, usage };
			}
			reason = checked.reason;
			console.warn(
				`[ai] OpenCode answer ${attempt} of ${OPENCODE_ANSWER_ATTEMPTS} unusable: ${reason}`
			);
			messages.push(
				{
					role: "assistant",
					content: completion.text.slice(0, MAX_ECHO_CHARS) || "(empty)",
				},
				{ role: "user", content: retryPrompt(reason) }
			);
		}
	} catch (error) {
		if (timedOut) {
			throw new Error(`Timeout after ${timeoutMs}ms`);
		}
		throw explain(error);
	} finally {
		clearTimeout(timer);
	}
	throw new Error(
		`OpenCode answer unusable after ${OPENCODE_ANSWER_ATTEMPTS} tries: ${reason}`
	);
}
