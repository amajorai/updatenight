import { randomUUID } from "node:crypto";
import type { LanguageModel } from "ai";
import {
	type OpenCodeConnection,
	OpenCodeStatusError,
	openCodeUrl,
} from "./opencode-client.ts";
import {
	type OpenCodeUserContent,
	openCodeUserContent,
} from "./opencode-picture-parts.ts";

/**
 * The OpenAI style chat of the OpenCode Go plan as an AI SDK language model,
 * so the site's AI chat (apps/server, POST /ai) runs `streamText` with tools
 * on it the same way it does on Google. It speaks `/chat/completions` with
 * `stream: true`: text and tool calls arrive piece by piece, the model's
 * reasoning is never passed on, and each call gets its own Go session id.
 * Errors name the HTTP status only: never the key or the answer body.
 */

/** The client name Go asks for, apart from the ingest jobs. */
export const OPENCODE_CHAT_USER_AGENT = "updatenight-chat/1.0";

type ModelV3 = Extract<LanguageModel, { specificationVersion: "v3" }>;
type CallOptions = Parameters<ModelV3["doStream"]>[0];
type StreamResult = Awaited<ReturnType<ModelV3["doStream"]>>;
type GenerateResult = Awaited<ReturnType<ModelV3["doGenerate"]>>;
type StreamPart =
	StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;
type FinishPart = Extract<StreamPart, { type: "finish" }>;
type PromptMessage = CallOptions["prompt"][number];
type ToolResultOutput = Extract<
	Extract<PromptMessage, { role: "tool" }>["content"][number],
	{ type: "tool-result" }
>["output"];

const DATA_PREFIX = "data:";
const DONE_MARKER = "[DONE]";
const RE_LINE_BREAK = /\r?\n/;
const TEXT_ID = "text-0";

/** One message of the OpenAI style chat request. */
export type OpenCodeWireMessage =
	| { content: string; role: "system" }
	| { content: OpenCodeUserContent; role: "user" }
	| {
			content: string | null;
			role: "assistant";
			tool_calls?: {
				function: { arguments: string; name: string };
				id: string;
				type: "function";
			}[];
	  }
	| { content: string; role: "tool"; tool_call_id: string };

function outputText(output: ToolResultOutput): string {
	switch (output.type) {
		case "text":
		case "error-text":
			return output.value;
		case "json":
		case "error-json":
			return JSON.stringify(output.value);
		case "execution-denied":
			return output.reason ?? "The tool call was denied.";
		default:
			return output.value
				.map((item) => (item.type === "text" ? item.text : ""))
				.join("");
	}
}

/** The AI SDK prompt as the messages of an OpenAI style chat request. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one pass over every role and part kind of the prompt
export function openCodeMessages(
	prompt: CallOptions["prompt"]
): OpenCodeWireMessage[] {
	const messages: OpenCodeWireMessage[] = [];
	for (const message of prompt) {
		if (message.role === "system") {
			messages.push({ role: "system", content: message.content });
		} else if (message.role === "user") {
			messages.push({
				role: "user",
				content: openCodeUserContent(message.content),
			});
		} else if (message.role === "assistant") {
			let text = "";
			const calls: NonNullable<
				Extract<OpenCodeWireMessage, { role: "assistant" }>["tool_calls"]
			> = [];
			for (const part of message.content) {
				if (part.type === "text") {
					text += part.text;
				} else if (part.type === "tool-call") {
					calls.push({
						id: part.toolCallId,
						type: "function",
						function: {
							name: part.toolName,
							arguments: JSON.stringify(part.input ?? {}),
						},
					});
				}
			}
			messages.push({
				role: "assistant",
				content: text || null,
				...(calls.length ? { tool_calls: calls } : {}),
			});
		} else {
			for (const part of message.content) {
				if (part.type === "tool-result") {
					messages.push({
						role: "tool",
						tool_call_id: part.toolCallId,
						content: outputText(part.output),
					});
				}
			}
		}
	}
	return messages;
}

function toolChoice(choice: CallOptions["toolChoice"]) {
	if (!choice) {
		return;
	}
	return choice.type === "tool"
		? { type: "function", function: { name: choice.toolName } }
		: choice.type;
}

/** The body of one streamed chat request. */
export function openCodeRequestBody(model: string, options: CallOptions) {
	const tools = (options.tools ?? []).flatMap((tool) =>
		tool.type === "function"
			? [
					{
						type: "function",
						function: {
							name: tool.name,
							description: tool.description,
							parameters: tool.inputSchema,
						},
					},
				]
			: []
	);
	return {
		model,
		messages: openCodeMessages(options.prompt),
		stream: true,
		stream_options: { include_usage: true },
		...(options.maxOutputTokens === undefined
			? {}
			: { max_tokens: options.maxOutputTokens }),
		...(options.temperature === undefined
			? {}
			: { temperature: options.temperature }),
		...(tools.length
			? { tools, tool_choice: toolChoice(options.toolChoice) ?? "auto" }
			: {}),
	};
}

/** The data payloads of an SSE body, until `[DONE]` or the end. */
export async function* readSseData(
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
				const trimmed = line.trim();
				if (!trimmed.startsWith(DATA_PREFIX)) {
					continue;
				}
				const data = trimmed.slice(DATA_PREFIX.length).trim();
				if (data === DONE_MARKER) {
					return;
				}
				yield data;
			}
			if (done) {
				return;
			}
		}
	} finally {
		await reader.cancel().catch(() => undefined);
	}
}

interface WireChunk {
	choices?: {
		delta?: {
			content?: unknown;
			tool_calls?: {
				function?: { arguments?: unknown; name?: unknown };
				id?: unknown;
				index?: unknown;
			}[];
		};
		finish_reason?: unknown;
	}[];
	error?: unknown;
	usage?: {
		completion_tokens?: unknown;
		completion_tokens_details?: { reasoning_tokens?: unknown };
		prompt_tokens?: unknown;
		prompt_tokens_details?: { cached_tokens?: unknown };
	};
}

function parseChunk(data: string): WireChunk | null {
	try {
		const chunk = JSON.parse(data) as unknown;
		return chunk && typeof chunk === "object" ? (chunk as WireChunk) : null;
	} catch {
		return null;
	}
}

const count = (value: unknown): number | undefined =>
	typeof value === "number" && Number.isFinite(value) ? value : undefined;

function usageOf(usage: WireChunk["usage"]): FinishPart["usage"] {
	const input = count(usage?.prompt_tokens);
	const output = count(usage?.completion_tokens);
	const cached = count(usage?.prompt_tokens_details?.cached_tokens);
	const reasoning = count(usage?.completion_tokens_details?.reasoning_tokens);
	return {
		inputTokens: {
			total: input,
			noCache:
				input !== undefined && cached !== undefined ? input - cached : input,
			cacheRead: cached,
			cacheWrite: undefined,
		},
		outputTokens: {
			total: output,
			text:
				output !== undefined && reasoning !== undefined
					? output - reasoning
					: output,
			reasoning,
		},
	};
}

function unifiedReason(
	raw: string | undefined,
	calledTools: boolean
): FinishPart["finishReason"]["unified"] {
	switch (raw) {
		case "stop":
			return "stop";
		case "length":
			return "length";
		case "content_filter":
			return "content-filter";
		case "tool_calls":
		case "function_call":
			return "tool-calls";
		default:
			return calledTools ? "tool-calls" : "other";
	}
}

function finishReasonOf(
	raw: string | undefined,
	calledTools: boolean
): FinishPart["finishReason"] {
	return { unified: unifiedReason(raw, calledTools), raw };
}

interface PendingCall {
	arguments: string;
	id: string;
	name: string;
}

/** The AI SDK stream parts of one OpenAI style SSE answer. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one loop keeps the text, the tool calls and the finish of a stream in step
export async function* openCodeStreamParts(
	body: ReadableStream<Uint8Array>
): AsyncGenerator<StreamPart> {
	yield { type: "stream-start", warnings: [] };
	const calls = new Map<number, PendingCall>();
	let textOpen = false;
	let finishRaw: string | undefined;
	let usage: WireChunk["usage"];
	for await (const data of readSseData(body)) {
		const chunk = parseChunk(data);
		if (!chunk) {
			continue;
		}
		if (chunk.error) {
			yield { type: "error", error: new Error("OpenCode chat stream error") };
			return;
		}
		usage = chunk.usage ?? usage;
		const choice = chunk.choices?.[0];
		if (typeof choice?.finish_reason === "string") {
			finishRaw = choice.finish_reason;
		}
		const content = choice?.delta?.content;
		if (typeof content === "string" && content) {
			if (!textOpen) {
				textOpen = true;
				yield { type: "text-start", id: TEXT_ID };
			}
			yield { type: "text-delta", id: TEXT_ID, delta: content };
		}
		for (const delta of choice?.delta?.tool_calls ?? []) {
			const index = typeof delta.index === "number" ? delta.index : 0;
			let call = calls.get(index);
			if (!call) {
				const name = delta.function?.name;
				if (typeof name !== "string" || !name) {
					continue;
				}
				call = {
					id:
						typeof delta.id === "string" && delta.id ? delta.id : randomUUID(),
					name,
					arguments: "",
				};
				calls.set(index, call);
				yield { type: "tool-input-start", id: call.id, toolName: call.name };
			}
			const piece = delta.function?.arguments;
			if (typeof piece === "string" && piece) {
				call.arguments += piece;
				yield { type: "tool-input-delta", id: call.id, delta: piece };
			}
		}
	}
	if (textOpen) {
		yield { type: "text-end", id: TEXT_ID };
	}
	for (const call of calls.values()) {
		yield { type: "tool-input-end", id: call.id };
		yield {
			type: "tool-call",
			toolCallId: call.id,
			toolName: call.name,
			input: call.arguments || "{}",
		};
	}
	yield {
		type: "finish",
		usage: usageOf(usage),
		finishReason: finishReasonOf(finishRaw, calls.size > 0),
	};
}

function readableOf<T>(source: AsyncGenerator<T>): ReadableStream<T> {
	return new ReadableStream<T>({
		async pull(controller) {
			const next = await source.next();
			if (next.done) {
				controller.close();
			} else {
				controller.enqueue(next.value);
			}
		},
		async cancel() {
			await source.return(undefined);
		},
	});
}

export interface OpenCodeModelSettings {
	connection: OpenCodeConnection;
	model: string;
}

/** The OpenCode Go chat model `model` as an AI SDK language model. */
export function openCodeLanguageModel(
	settings: OpenCodeModelSettings
): ModelV3 {
	async function doStream(options: CallOptions): Promise<StreamResult> {
		const response = await fetch(
			openCodeUrl(settings.connection.baseUrl, "/chat/completions"),
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${settings.connection.apiKey}`,
					"Content-Type": "application/json",
					"User-Agent": OPENCODE_CHAT_USER_AGENT,
					"x-opencode-session": `updatenight-chat-${randomUUID()}`,
				},
				body: JSON.stringify(openCodeRequestBody(settings.model, options)),
				signal: options.abortSignal,
			}
		);
		if (!(response.ok && response.body)) {
			await response.body?.cancel().catch(() => undefined);
			throw new OpenCodeStatusError("OpenCode chat", response.status, null);
		}
		return { stream: readableOf(openCodeStreamParts(response.body)) };
	}

	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one branch per kind of stream part
	async function doGenerate(options: CallOptions): Promise<GenerateResult> {
		const { stream } = await doStream(options);
		const content: GenerateResult["content"] = [];
		let text = "";
		let finish: FinishPart | null = null;
		const reader = stream.getReader();
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			if (value.type === "text-delta") {
				text += value.delta;
			} else if (value.type === "tool-call") {
				content.push(value);
			} else if (value.type === "finish") {
				finish = value;
			} else if (value.type === "error") {
				throw value.error;
			}
		}
		if (!finish) {
			throw new Error("OpenCode chat answer ended without a finish");
		}
		return {
			content: text ? [{ type: "text", text }, ...content] : content,
			finishReason: finish.finishReason,
			usage: finish.usage,
			warnings: [],
		};
	}

	return {
		specificationVersion: "v3",
		provider: "opencode.chat",
		modelId: settings.model,
		supportedUrls: {},
		doGenerate,
		doStream,
	};
}
