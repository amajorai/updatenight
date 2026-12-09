import { afterEach, describe, expect, it, mock } from "bun:test";
import {
	OPENCODE_CHAT_USER_AGENT,
	readAnswerText,
	streamedChunkText,
	streamOpenCodeChat,
} from "./opencode-chat.ts";
import { OpenCodeStatusError } from "./opencode-client.ts";

const realFetch = globalThis.fetch;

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

function chunk(delta: Record<string, unknown>): string {
	return `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
}

async function collect(source: AsyncGenerator<string>): Promise<string[]> {
	const out: string[] = [];
	for await (const piece of source) {
		out.push(piece);
	}
	return out;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("OpenCode chat stream", () => {
	it("passes on the answer text and never the reasoning", async () => {
		const body = sseBody([
			chunk({ role: "assistant" }),
			chunk({ reasoning_content: "thinking about it" }),
			chunk({ content: "E2B runs " }),
			chunk({ content: "sandboxes." }),
			"data: [DONE]\n\n",
			chunk({ content: "after done" }),
		]);
		expect(await collect(readAnswerText(body))).toEqual([
			"E2B runs ",
			"sandboxes.",
		]);
	});

	it("joins a chunk split across network reads and skips bad lines", async () => {
		const whole = chunk({ content: "split answer" });
		const body = sseBody([
			": keep-alive\n",
			"data: not json\n",
			whole.slice(0, 17),
			whole.slice(17),
			`data: ${JSON.stringify({ choices: [{ delta: { content: "end" } }] })}`,
		]);
		expect(await collect(readAnswerText(body))).toEqual([
			"split answer",
			"end",
		]);
	});

	it("reads the text of one chunk", () => {
		expect(streamedChunkText('{"choices":[{"delta":{"content":"hi"}}]}')).toBe(
			"hi"
		);
		expect(streamedChunkText('{"choices":[{"delta":{"content":7}}]}')).toBe("");
		expect(streamedChunkText("{")).toBe("");
	});

	it("asks for a streamed answer with its own client name and session", async () => {
		const fetchMock = mock(
			async (_url: string | URL | Request, _init?: RequestInit) =>
				new Response(sseBody([chunk({ content: "ok" }), "data: [DONE]\n\n"]), {
					status: 200,
				})
		);
		globalThis.fetch = fetchMock as unknown as typeof fetch;

		const pieces = await streamOpenCodeChat({
			connection: { apiKey: "test-key", baseUrl: "https://go.example/v1/" },
			model: "test-model",
			maxOutputTokens: 800,
			messages: [{ role: "user", content: "hello" }],
			signal: new AbortController().signal,
		});
		expect(await collect(pieces)).toEqual(["ok"]);

		const [url, init] = fetchMock.mock.calls[0] ?? [];
		expect(String(url)).toBe("https://go.example/v1/chat/completions");
		const headers = init?.headers as Record<string, string>;
		expect(headers.Authorization).toBe("Bearer test-key");
		expect(headers["User-Agent"]).toBe(OPENCODE_CHAT_USER_AGENT);
		expect(headers["x-opencode-session"]).toStartWith("updatenight-chat-");
		expect(JSON.parse(String(init?.body))).toEqual({
			model: "test-model",
			messages: [{ role: "user", content: "hello" }],
			max_tokens: 800,
			stream: true,
		});
	});

	it("throws the status, never the key or the body, when refused", async () => {
		globalThis.fetch = mock(
			async () => new Response("bad key test-key", { status: 401 })
		) as unknown as typeof fetch;

		const opening = streamOpenCodeChat({
			connection: { apiKey: "test-key" },
			model: "test-model",
			maxOutputTokens: 800,
			messages: [{ role: "user", content: "hello" }],
			signal: new AbortController().signal,
		});
		await expect(opening).rejects.toBeInstanceOf(OpenCodeStatusError);
		await expect(opening).rejects.toThrow(
			"OpenCode chat request failed with status 401"
		);
		const error = await opening.catch((caught: Error) => caught);
		expect(String(error)).not.toContain("test-key");
	});
});
