import { afterEach, describe, expect, it, mock } from "bun:test";
import { OpenCodeStatusError } from "./opencode-client.ts";
import {
	OPENCODE_CHAT_USER_AGENT,
	openCodeLanguageModel,
	openCodeMessages,
	openCodeRequestBody,
	openCodeStreamParts,
} from "./opencode-language-model.ts";

const realFetch = globalThis.fetch;

type Model = ReturnType<typeof openCodeLanguageModel>;
type CallOptions = Parameters<Model["doStream"]>[0];

function sseBody(pieces: string[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream({
		start(controller) {
			for (const piece of pieces) {
				controller.enqueue(encoder.encode(piece));
			}
			controller.close();
		},
	});
}

function chunk(body: Record<string, unknown>): string {
	return `data: ${JSON.stringify(body)}\n\n`;
}

function delta(value: Record<string, unknown>, finish?: string): string {
	return chunk({ choices: [{ delta: value, finish_reason: finish ?? null }] });
}

async function collect<T>(source: AsyncIterable<T>): Promise<T[]> {
	const out: T[] = [];
	for await (const item of source) {
		out.push(item);
	}
	return out;
}

const userPrompt: CallOptions["prompt"] = [
	{ role: "system", content: "Be brief." },
	{ role: "user", content: [{ type: "text", text: "hello" }] },
];

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("OpenCode stream parts", () => {
	it("streams the answer text, never the reasoning, and finishes", async () => {
		const parts = await collect(
			openCodeStreamParts(
				sseBody([
					delta({ role: "assistant" }),
					delta({ reasoning_content: "thinking about it" }),
					delta({ content: "E2B runs " }),
					delta({ content: "sandboxes." }, "stop"),
					chunk({
						choices: [],
						usage: {
							prompt_tokens: 12,
							completion_tokens: 5,
							prompt_tokens_details: { cached_tokens: 2 },
						},
					}),
					"data: [DONE]\n\n",
					delta({ content: "after done" }),
				])
			)
		);
		expect(parts.map((part) => part.type)).toEqual([
			"stream-start",
			"text-start",
			"text-delta",
			"text-delta",
			"text-end",
			"finish",
		]);
		expect(JSON.stringify(parts)).not.toContain("thinking");
		const finish = parts.at(-1);
		expect(finish).toMatchObject({
			type: "finish",
			finishReason: { unified: "stop", raw: "stop" },
			usage: {
				inputTokens: { total: 12, noCache: 10, cacheRead: 2 },
				outputTokens: { total: 5 },
			},
		});
	});

	it("joins a tool call split across chunks and network reads", async () => {
		const first = delta({
			tool_calls: [
				{
					index: 0,
					id: "call-1",
					function: { name: "saveTool", arguments: '{"kind":' },
				},
			],
		});
		const parts = await collect(
			openCodeStreamParts(
				sseBody([
					": keep-alive\n",
					"data: not json\n",
					first.slice(0, 20),
					first.slice(20),
					delta(
						{ tool_calls: [{ index: 0, function: { arguments: '"tool"}' } }] },
						"tool_calls"
					),
				])
			)
		);
		const call = parts.find((part) => part.type === "tool-call");
		expect(call).toEqual({
			type: "tool-call",
			toolCallId: "call-1",
			toolName: "saveTool",
			input: '{"kind":"tool"}',
		});
		expect(parts.at(-1)).toMatchObject({
			type: "finish",
			finishReason: { unified: "tool-calls" },
		});
	});

	it("reports a provider error without its text", async () => {
		const parts = await collect(
			openCodeStreamParts(
				sseBody([chunk({ error: { message: "secret detail key-123" } })])
			)
		);
		const error = parts.find((part) => part.type === "error");
		expect(error).toBeDefined();
		expect(String((error as { error: unknown }).error)).not.toContain(
			"key-123"
		);
	});
});

describe("OpenCode request", () => {
	it("maps tool calls and tool results of the prompt", () => {
		expect(
			openCodeMessages([
				...userPrompt,
				{
					role: "assistant",
					content: [
						{ type: "reasoning", text: "hidden" },
						{
							type: "tool-call",
							toolCallId: "call-1",
							toolName: "searchCatalog",
							input: { query: "sandbox" },
						},
					],
				},
				{
					role: "tool",
					content: [
						{
							type: "tool-result",
							toolCallId: "call-1",
							toolName: "searchCatalog",
							output: { type: "json", value: [{ slug: "e2b" }] },
						},
					],
				},
			])
		).toEqual([
			{ role: "system", content: "Be brief." },
			{ role: "user", content: "hello" },
			{
				role: "assistant",
				content: null,
				tool_calls: [
					{
						id: "call-1",
						type: "function",
						function: {
							name: "searchCatalog",
							arguments: '{"query":"sandbox"}',
						},
					},
				],
			},
			{ role: "tool", tool_call_id: "call-1", content: '[{"slug":"e2b"}]' },
		]);
	});

	it("sends the tools as functions with automatic choice", () => {
		const body = openCodeRequestBody("test-model", {
			prompt: userPrompt,
			maxOutputTokens: 1200,
			tools: [
				{
					type: "function",
					name: "saveTool",
					description: "Save a tool.",
					inputSchema: { type: "object", properties: {} },
				},
			],
		});
		expect(body).toMatchObject({
			model: "test-model",
			max_tokens: 1200,
			stream: true,
			tool_choice: "auto",
			tools: [
				{
					type: "function",
					function: {
						name: "saveTool",
						description: "Save a tool.",
						parameters: { type: "object", properties: {} },
					},
				},
			],
		});
	});

	it("asks with its own client name and session", async () => {
		const fetchMock = mock(
			async (_url: string | URL | Request, _init?: RequestInit) =>
				new Response(sseBody([delta({ content: "ok" }), "data: [DONE]\n\n"]), {
					status: 200,
				})
		);
		globalThis.fetch = fetchMock as unknown as typeof fetch;
		const model = openCodeLanguageModel({
			connection: { apiKey: "test-key", baseUrl: "https://go.example/v1/" },
			model: "test-model",
		});
		const result = await model.doGenerate({ prompt: userPrompt });
		expect(result.content).toEqual([{ type: "text", text: "ok" }]);

		const [url, init] = fetchMock.mock.calls[0] ?? [];
		expect(String(url)).toBe("https://go.example/v1/chat/completions");
		const headers = init?.headers as Record<string, string>;
		expect(headers.Authorization).toBe("Bearer test-key");
		expect(headers["User-Agent"]).toBe(OPENCODE_CHAT_USER_AGENT);
		expect(headers["x-opencode-session"]).toStartWith("updatenight-chat-");
	});

	it("throws the status, never the key or the body, when refused", async () => {
		globalThis.fetch = mock(
			async () => new Response("bad key test-key", { status: 401 })
		) as unknown as typeof fetch;
		const model = openCodeLanguageModel({
			connection: { apiKey: "test-key" },
			model: "test-model",
		});
		const opening = model.doStream({ prompt: userPrompt });
		await expect(opening).rejects.toBeInstanceOf(OpenCodeStatusError);
		const error = await Promise.resolve(opening).catch(
			(caught: Error) => caught
		);
		expect(String(error)).toContain("status 401");
		expect(String(error)).not.toContain("test-key");
	});
});
