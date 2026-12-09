import type { OpenCodeChatMessage } from "@updatenight/ai";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";

/**
 * The /ai answer on the OpenCode Go plan: the model's text streamed to the
 * page in the same UI message stream that streamText makes for Google, so
 * the clients (web, TanStack and native) need no change. CHAT_MODEL picks the
 * model; unset means the plan's default model of the ingest jobs.
 */

const TEXT_PART_ID = "answer";

export interface OpenCodeAnswer {
	maxOutputTokens: number;
	messages: OpenCodeChatMessage[];
	/** Runs once when the answer ends, fails or is cancelled. */
	onDone: () => void;
	signal: AbortSignal;
	system: string;
}

/** The model of chat: CHAT_MODEL, else the plan's default model. */
export function openCodeChatModel(
	defaultModel: string,
	source: Record<string, string | undefined> = process.env
): string {
	return source.CHAT_MODEL?.trim() || defaultModel;
}

/**
 * Opens the model's answer, then streams it. A refused request throws before
 * the response exists, so the route answers its usual error status.
 */
export async function openCodeAnswerResponse(
	answer: OpenCodeAnswer
): Promise<Response> {
	const { OPENCODE_DEFAULT_MODEL, streamOpenCodeChat } = await import(
		"@updatenight/ai"
	);
	const pieces = await streamOpenCodeChat({
		connection: {
			apiKey: process.env.OPENCODE_API_KEY?.trim() ?? "",
			baseUrl: process.env.OPENCODE_BASE_URL,
		},
		model: openCodeChatModel(OPENCODE_DEFAULT_MODEL),
		maxOutputTokens: answer.maxOutputTokens,
		messages: [{ role: "system", content: answer.system }, ...answer.messages],
		signal: answer.signal,
	});

	const stream = createUIMessageStream({
		execute: async ({ writer }) => {
			try {
				writer.write({ type: "start" });
				writer.write({ type: "text-start", id: TEXT_PART_ID });
				for await (const delta of pieces) {
					writer.write({ type: "text-delta", id: TEXT_PART_ID, delta });
				}
				writer.write({ type: "text-end", id: TEXT_PART_ID });
				writer.write({ type: "finish" });
			} finally {
				answer.onDone();
			}
		},
		onError: (error) => {
			console.error("[/ai] stream error:", error);
			return "The assistant could not finish this response.";
		},
	});
	return createUIMessageStreamResponse({ stream });
}
