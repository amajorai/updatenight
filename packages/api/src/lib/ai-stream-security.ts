import { AGENT_TOOL_NAMES } from "@updatenight/types/agent";
import { z } from "zod";
import {
	actionResultDataSchema,
	pendingActionDataSchema,
} from "./agent/agent-contract.ts";
import {
	PAGE_CONTEXT_PART,
	pageContextDataSchema,
} from "./agent/agent-page-path.ts";
import {
	CHAT_PICTURE_PART,
	chatPictureDataSchema,
} from "./agent/agent-picture-data.ts";

/**
 * The shared gate of the chat stream: the raw UI message history a client
 * may send back, bounded in count and size, with unknown part types and
 * unknown keys rejected. The chat route narrows it further per role.
 */

const MAX_PART_TEXT = 8000;
const MAX_PART_JSON = 8000;
const MAX_HISTORY_SIZE = 64_000;

const providerMetadata = z
	.record(z.string().max(100), z.record(z.string().max(100), z.json()))
	.optional();

/** Any JSON value whose serialized form stays under `MAX_PART_JSON`. */
const boundedJson = z
	.json()
	.refine(
		(value) => JSON.stringify(value).length <= MAX_PART_JSON,
		"Too large"
	);

const partId = z.string().max(200).optional();

/**
 * A tool part of an assistant message as the AI SDK stores it in history.
 * The chat route never hands these to the model; they are only bounded here
 * so a history the page kept can come back.
 */
const toolPart = z.strictObject({
	type: z.enum(AGENT_TOOL_NAMES.map((name) => `tool-${name}` as const)),
	toolCallId: z.string().min(1).max(200),
	state: z.enum([
		"input-streaming",
		"input-available",
		"approval-requested",
		"approval-responded",
		"output-available",
		"output-error",
		"output-denied",
	]),
	title: z.string().max(200).optional(),
	input: boundedJson.optional(),
	rawInput: boundedJson.optional(),
	output: boundedJson.optional(),
	errorText: z.string().max(2000).optional(),
	providerExecuted: z.boolean().optional(),
	preliminary: z.boolean().optional(),
	callProviderMetadata: providerMetadata,
	approval: z
		.strictObject({
			id: z.string().max(200),
			approved: z.boolean().optional(),
			reason: z.string().max(500).optional(),
		})
		.optional(),
});

export const chatMessagePart = z.union([
	z.discriminatedUnion("type", [
		z.strictObject({
			type: z.literal("text"),
			text: z.string().max(MAX_PART_TEXT),
			state: z.enum(["streaming", "done"]).optional(),
			providerMetadata,
		}),
		z.strictObject({
			type: z.literal("reasoning"),
			text: z.string().max(MAX_PART_TEXT),
			state: z.enum(["streaming", "done"]).optional(),
			providerMetadata,
		}),
		z.strictObject({ type: z.literal("step-start") }),
		z.strictObject({
			type: z.literal("data-pending-action"),
			id: partId,
			data: pendingActionDataSchema,
		}),
		z.strictObject({
			type: z.literal("data-action-result"),
			id: partId,
			data: actionResultDataSchema,
		}),
		z.strictObject({
			type: z.literal(PAGE_CONTEXT_PART),
			id: partId,
			data: pageContextDataSchema,
		}),
		z.strictObject({
			type: z.literal(CHAT_PICTURE_PART),
			id: partId,
			data: chatPictureDataSchema,
		}),
	]),
	toolPart,
]);
export type ChatMessagePart = z.infer<typeof chatMessagePart>;

/** The size a part counts toward the history: its text, else its JSON. */
function partSize(part: ChatMessagePart): number {
	return part.type === "text" || part.type === "reasoning"
		? part.text.length
		: JSON.stringify(part).length;
}

export const chatInput = z
	.object({
		messages: z
			.array(
				z.strictObject({
					id: z.string().max(200),
					role: z.enum(["user", "assistant"]),
					parts: z.array(chatMessagePart).min(1).max(16),
				})
			)
			.min(1)
			.max(32),
	})
	.passthrough()
	.refine(
		(body) =>
			body.messages.reduce(
				(total, message) =>
					total +
					message.parts.reduce((size, part) => size + partSize(part), 0),
				0
			) <= MAX_HISTORY_SIZE,
		"Chat history is too large"
	);
export type ChatInput = z.infer<typeof chatInput>;

const active = new Map<string, number>();
let totalActive = 0;
export function reserveChatStream(userId: string): (() => void) | null {
	const count = active.get(userId) ?? 0;
	if (count >= 2 || totalActive >= 16) {
		return null;
	}
	active.set(userId, count + 1);
	totalActive++;
	let released = false;
	return () => {
		if (released) {
			return;
		}
		released = true;
		totalActive--;
		const remaining = (active.get(userId) ?? 1) - 1;
		if (remaining) {
			active.set(userId, remaining);
		} else {
			active.delete(userId);
		}
	};
}
