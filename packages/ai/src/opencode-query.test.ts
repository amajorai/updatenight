import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { z } from "zod";
import {
	type AiBackend,
	AiBackendConfigError,
	aiLimitRetryAt,
	aiModelId,
	OPENCODE_DEFAULT_MODEL,
	OpenCodeLimitError,
	resolveAiBackend,
} from "./ai-backend.ts";
import { ClaudeLimitError } from "./claude-accounts.ts";
import {
	OPENCODE_DEFAULT_BASE_URL,
	OPENCODE_USER_AGENT,
} from "./opencode-client.ts";
import {
	OPENCODE_ANSWER_ATTEMPTS,
	queryObjectOpenCode,
	responseFormatFor,
} from "./opencode-query.ts";

const KEY = "opencode-test-key-value";
const BACKEND: Extract<AiBackend, { kind: "opencode" }> = {
	kind: "opencode",
	apiKey: KEY,
	model: "deepseek-v4.1-flash",
};
const TIMEOUT_MS = 5000;
const SESSION_RE = /^updatenight-/;
const OPTIONS = { retryBaseMs: 1 };

const verdictSchema = z.object({
	keep: z.boolean(),
	kind: z.enum(["tool", "news", "skip"]),
	reason: z.string(),
});

interface SentRequest {
	body: {
		messages: Array<{ content: string; role: string }>;
		model: string;
		response_format?: { json_schema?: { schema?: unknown }; type: string };
	};
	headers: Record<string, string>;
	url: string;
}

const realFetch = globalThis.fetch;
let sent: SentRequest[] = [];

function completion(content: string, finishReason = "stop"): Response {
	return Response.json({
		choices: [{ finish_reason: finishReason, message: { content } }],
		usage: { prompt_tokens: 100, completion_tokens: 20 },
	});
}

/** Answers each request with the next response in `answers`. */
function serve(answers: Array<() => Response>): void {
	sent = [];
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		sent.push({
			url: String(input),
			headers: init?.headers as Record<string, string>,
			body: JSON.parse(String(init?.body)),
		});
		const next = answers[sent.length - 1] ?? answers.at(-1);
		if (!next) {
			return Promise.reject(new Error("no answer left"));
		}
		return Promise.resolve(next());
	}) as typeof fetch;
}

function ask() {
	return queryObjectOpenCode(
		BACKEND,
		"Is this a tool?",
		"You sort links.",
		verdictSchema,
		TIMEOUT_MS,
		OPTIONS
	);
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("queryObjectOpenCode", () => {
	it("answers a valid object from one chat completion", async () => {
		serve([() => completion('{"keep":true,"kind":"tool","reason":"a CLI"}')]);
		const result = await ask();
		expect(result.object).toEqual({
			keep: true,
			kind: "tool",
			reason: "a CLI",
		});
		expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 20 });
		expect(sent).toHaveLength(1);
		const [request] = sent;
		expect(request?.url).toBe(`${OPENCODE_DEFAULT_BASE_URL}/chat/completions`);
		expect(request?.headers.Authorization).toBe(`Bearer ${KEY}`);
		expect(request?.headers["User-Agent"]).toBe(OPENCODE_USER_AGENT);
		expect(request?.headers["x-opencode-session"]).toMatch(SESSION_RE);
		expect(request?.body.model).toBe("deepseek-v4.1-flash");
		expect(request?.body.messages[0]).toEqual({
			role: "system",
			content: "You sort links.",
		});
		expect(request?.body.response_format?.type).toBe("json_schema");
		const schema = request?.body.response_format?.json_schema?.schema as {
			properties: { kind: { enum: string[] } };
		};
		expect(schema.properties.kind.enum).toEqual(["tool", "news", "skip"]);
	});

	it("asks again after an answer that is not JSON, in the same session", async () => {
		serve([
			() => completion("Sure! Here is my verdict: keep it."),
			() =>
				completion(
					'```json\n{"keep":false,"kind":"skip","reason":"spam"}\n```'
				),
		]);
		const result = await ask();
		expect(result.object.kind).toBe("skip");
		expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 40 });
		expect(sent).toHaveLength(2);
		expect(sent[1]?.headers["x-opencode-session"]).toBe(
			sent[0]?.headers["x-opencode-session"] as string
		);
		const retry = sent[1]?.body.messages ?? [];
		expect(retry).toHaveLength(4);
		expect(retry[2]?.role).toBe("assistant");
		expect(retry[3]?.content).toContain("not valid JSON");
	});

	it("fails after the bounded tries when the JSON never fits the schema", async () => {
		serve([() => completion('{"keep":"yes","kind":"maybe"}')]);
		await expect(ask()).rejects.toThrow(
			`OpenCode answer unusable after ${OPENCODE_ANSWER_ATTEMPTS} tries`
		);
		expect(sent).toHaveLength(OPENCODE_ANSWER_ATTEMPTS);
		expect(sent.at(-1)?.body.messages.at(-1)?.content).toContain(
			"does not match the required shape"
		);
	});

	it("names the keys of an answer in the wrong shape, never its text", async () => {
		serve([
			() => completion('{"verdict":"secret words","my answer":{"keep":true}}'),
			() => completion('{"keep":true,"kind":"tool","reason":"a CLI"}'),
		]);
		expect((await ask()).object.kind).toBe("tool");
		const retry = sent[1]?.body.messages.at(-1)?.content ?? "";
		expect(retry).toContain("an object with the keys verdict, my_answer");
		expect(retry).not.toContain("secret words");
	});

	it("takes an answer out of a wrapper that holds nothing else", async () => {
		const answer = '{"keep":true,"kind":"tool","reason":"a CLI"}';
		for (const wrapped of [`{"result":${answer}}`, `[${answer}]`]) {
			serve([() => completion(wrapped)]);
			expect((await ask()).object).toEqual({
				keep: true,
				kind: "tool",
				reason: "a CLI",
			});
			expect(sent).toHaveLength(1);
		}
	});

	it("turns a 429 on every try into a limit error the stages wait on", async () => {
		const before = Date.now();
		serve([
			() =>
				new Response(`quota reached for ${KEY}`, {
					status: 429,
					headers: { "retry-after": "120" },
				}),
		]);
		const error = await ask().catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(OpenCodeLimitError);
		expect(String(error)).not.toContain(KEY);
		const retryAt = aiLimitRetryAt(error);
		expect(retryAt?.getTime()).toBeGreaterThanOrEqual(before + 120_000);
		expect(sent.length).toBeGreaterThan(1);
	});

	it("recovers when a 429 or 5xx is followed by an answer", async () => {
		serve([
			() => new Response("busy", { status: 503 }),
			() => completion('{"keep":true,"kind":"news","reason":"launch"}'),
		]);
		expect((await ask()).object.kind).toBe("news");
	});

	it("names a refused key without echoing it, and does not retry", async () => {
		serve([() => new Response(`bad key ${KEY}`, { status: 401 })]);
		const error = await ask().catch((caught: unknown) => caught);
		expect(String(error)).toContain("OpenCode refused OPENCODE_API_KEY");
		expect(String(error)).not.toContain(KEY);
		expect(aiLimitRetryAt(error)).toBeNull();
		expect(sent).toHaveLength(1);
	});

	it("uses OPENCODE_BASE_URL without its trailing slash", async () => {
		serve([() => completion('{"keep":true,"kind":"tool","reason":"x"}')]);
		await queryObjectOpenCode(
			{ ...BACKEND, baseUrl: "https://gateway.example/v1/" },
			"p",
			"s",
			verdictSchema,
			TIMEOUT_MS,
			OPTIONS
		);
		expect(sent[0]?.url).toBe("https://gateway.example/v1/chat/completions");
	});
});

describe("responseFormatFor", () => {
	it("sends JSON mode for a schema that accepts anything", () => {
		expect(responseFormatFor(z.unknown())).toEqual({ type: "json_object" });
	});

	it("leaves the format to the prompt for a top level array", () => {
		expect(responseFormatFor(z.array(z.string()))).toBeUndefined();
	});
});

describe("resolveAiBackend", () => {
	it("keeps Claude as the default", () => {
		expect(resolveAiBackend({})).toEqual({ kind: "claude" });
		expect(resolveAiBackend({ AI_BACKEND: "claude" })).toEqual({
			kind: "claude",
		});
		expect(aiModelId("claude-model", {})).toBe("claude-model");
	});

	it("selects OpenCode with deepseek-v4.1-flash unless AI_MODEL names another", () => {
		const base = { AI_BACKEND: "opencode", OPENCODE_API_KEY: KEY };
		expect(resolveAiBackend(base)).toEqual({
			kind: "opencode",
			apiKey: KEY,
			model: OPENCODE_DEFAULT_MODEL,
		});
		expect(OPENCODE_DEFAULT_MODEL).toBe("deepseek-v4.1-flash");
		expect(aiModelId("claude-model", { ...base, AI_MODEL: "other" })).toBe(
			"other"
		);
		expect(
			resolveAiBackend({ ...base, OPENCODE_BASE_URL: " https://x.example " })
		).toMatchObject({ baseUrl: "https://x.example" });
	});

	it("refuses a missing key or an unknown backend instead of falling back", () => {
		expect(() => resolveAiBackend({ AI_BACKEND: "opencode" })).toThrow(
			AiBackendConfigError
		);
		expect(() => resolveAiBackend({ AI_BACKEND: "openai" })).toThrow(
			AiBackendConfigError
		);
	});
});

describe("aiLimitRetryAt", () => {
	it("reads both backends' limit errors and nothing else", () => {
		const at = new Date("2026-12-03T00:00:00Z");
		expect(aiLimitRetryAt(new ClaudeLimitError(at))).toEqual(at);
		expect(aiLimitRetryAt(new OpenCodeLimitError(at))).toEqual(at);
		expect(aiLimitRetryAt(new Error("other"))).toBeNull();
	});
});

describe("queryObject backend switch", () => {
	const saved = { ...process.env };

	beforeEach(() => {
		process.env.AI_BACKEND = "opencode";
		process.env.OPENCODE_API_KEY = KEY;
		Reflect.deleteProperty(process.env, "AI_MODEL");
	});

	afterEach(() => {
		for (const name of ["AI_BACKEND", "OPENCODE_API_KEY", "AI_MODEL"]) {
			if (saved[name] === undefined) {
				Reflect.deleteProperty(process.env, name);
			} else {
				process.env[name] = saved[name];
			}
		}
	});

	it("routes queryObject to OpenCode when AI_BACKEND=opencode", async () => {
		const { queryObject } = await import("./claude-query.ts");
		serve([() => completion('{"keep":true,"kind":"tool","reason":"ok"}')]);
		const result = await queryObject("p", "s", verdictSchema, TIMEOUT_MS, {
			model: "claude-haiku-5-5",
		});
		expect(result.object.reason).toBe("ok");
		expect(sent[0]?.body.model).toBe(OPENCODE_DEFAULT_MODEL);
	});
});
