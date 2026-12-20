/**
 * Helpers of the chat route tests: what a fake model streams, the messages
 * a page sends, and what the page reads back from the UI message stream.
 */

export type StreamPart = Record<string, unknown>;

export interface ModelCall {
	maxOutputTokens?: number;
	prompt: Array<{ content: unknown; role: string }>;
	tools?: Array<{ name: string }>;
}

export const usage = {
	inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
	outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** A model step that answers with text. */
export function textStep(text: string): StreamPart[] {
	return [
		{ type: "stream-start", warnings: [] },
		{ type: "text-start", id: "t" },
		{ type: "text-delta", id: "t", delta: text },
		{ type: "text-end", id: "t" },
		{ type: "finish", usage, finishReason: { unified: "stop", raw: "stop" } },
	];
}

/** A model step that calls one tool. */
export function toolStep(toolName: string, input: unknown): StreamPart[] {
	return [
		{ type: "stream-start", warnings: [] },
		{
			type: "tool-call",
			toolCallId: `call-${toolName}`,
			toolName,
			input: JSON.stringify(input),
		},
		{
			type: "finish",
			usage,
			finishReason: { unified: "tool-calls", raw: "tool_calls" },
		},
	];
}

export function userMessage(id: string, text: string) {
	return { id, role: "user", parts: [{ type: "text", text }] };
}

/** The parts of a UI message stream as the page reads them. */
export async function streamParts(response: Response): Promise<StreamPart[]> {
	return (await response.text())
		.split("\n")
		.filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
		.map((line) => JSON.parse(line.slice("data: ".length)));
}

export function streamedText(parts: StreamPart[]): string {
	return parts
		.filter((part) => part.type === "text-delta")
		.map((part) => part.delta)
		.join("");
}

export function systemPrompt(call: ModelCall | undefined): string {
	const system = call?.prompt.find((message) => message.role === "system");
	return typeof system?.content === "string" ? system.content : "";
}
