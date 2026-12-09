import { randomUUID } from "node:crypto";
import {
	type OpenCodeConnection,
	OpenCodeStatusError,
	openCodeUrl,
} from "./opencode-client.ts";

/**
 * One streamed chat answer from the OpenAI style chat of the OpenCode Go plan,
 * used by the site's AI chat (apps/server, POST /ai). The answer text arrives
 * piece by piece; the model's reasoning is never passed on. A refused request
 * throws OpenCodeStatusError before any text, so the route can still answer
 * with an error status. Errors name the HTTP status only: never the key.
 */

/** The client name Go asks for, apart from the ingest jobs. */
export const OPENCODE_CHAT_USER_AGENT = "updatenight-chat/1.0";

const DATA_PREFIX = "data:";
const DONE_MARKER = "[DONE]";
const RE_LINE_BREAK = /\r?\n/;

export interface OpenCodeChatMessage {
	content: string;
	role: "assistant" | "system" | "user";
}

export interface OpenCodeChatRequest {
	connection: OpenCodeConnection;
	maxOutputTokens: number;
	messages: OpenCodeChatMessage[];
	model: string;
	signal: AbortSignal;
}

/** The answer text in one streamed chunk, or "" for a chunk with none. */
export function streamedChunkText(data: string): string {
	try {
		const chunk = JSON.parse(data) as {
			choices?: Array<{ delta?: { content?: unknown } }>;
		};
		const content = chunk.choices?.[0]?.delta?.content;
		return typeof content === "string" ? content : "";
	} catch {
		return "";
	}
}

/** The text of one SSE line; null once the stream says it is done. */
function lineText(line: string): string | null {
	const trimmed = line.trim();
	if (!trimmed.startsWith(DATA_PREFIX)) {
		return "";
	}
	const data = trimmed.slice(DATA_PREFIX.length).trim();
	return data === DONE_MARKER ? null : streamedChunkText(data);
}

/** The answer text of an OpenAI style SSE body, piece by piece. */
export async function* readAnswerText(
	body: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let pending = "";
	try {
		while (true) {
			const { done, value } = await reader.read();
			pending += done
				? decoder.decode()
				: decoder.decode(value, { stream: true });
			const lines = pending.split(RE_LINE_BREAK);
			pending = done ? "" : (lines.pop() ?? "");
			for (const line of lines) {
				const text = lineText(line);
				if (text === null) {
					return;
				}
				if (text) {
					yield text;
				}
			}
			if (done) {
				return;
			}
		}
	} finally {
		await reader.cancel().catch(() => undefined);
	}
}

/**
 * Opens one streamed answer. Go routes and caches by session, so each answer
 * gets its own session id, as the ingest calls do.
 */
export async function streamOpenCodeChat(
	request: OpenCodeChatRequest
): Promise<AsyncGenerator<string>> {
	const response = await fetch(
		openCodeUrl(request.connection.baseUrl, "/chat/completions"),
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${request.connection.apiKey}`,
				"Content-Type": "application/json",
				"User-Agent": OPENCODE_CHAT_USER_AGENT,
				"x-opencode-session": `updatenight-chat-${randomUUID()}`,
			},
			body: JSON.stringify({
				model: request.model,
				messages: request.messages,
				max_tokens: request.maxOutputTokens,
				stream: true,
			}),
			signal: request.signal,
		}
	);
	if (!(response.ok && response.body)) {
		await response.body?.cancel().catch(() => undefined);
		throw new OpenCodeStatusError("OpenCode chat", response.status, null);
	}
	return readAnswerText(response.body);
}
