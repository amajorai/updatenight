import type { ActionRecord } from "@updatenight/api/agent";
import { AGENT_TASK_TOOL_NAME } from "@updatenight/types/agent";
import type { ModelMessage } from "ai";
import type { z } from "zod";
import { type ChatInput, chatInput } from "./ai-security.ts";

/**
 * The chat route's reading of the history the page sends back. The shared
 * gate (chatInput) bounds the raw UI messages; this narrows them per role
 * and turns them into the model's history on the server's own terms:
 * - the member's turns carry text and the results of approve cards they
 *   answered (data-action-result);
 * - the assistant's turns carry text, approve cards (data-pending-action),
 *   tool parts and step markers.
 * Only text reaches the model. Tool parts and card contents from the page
 * are dropped, and an action the history names is described from the
 * server's record of it (looked up by id and the signed-in member), never
 * from what the page says happened.
 */

export const MAX_CHAT_MESSAGES = 32;
export const MAX_CHAT_MESSAGE_CHARACTERS = 2000;
export const MAX_ASSISTANT_TEXT_CHARACTERS = 8000;
export const MAX_CHAT_HISTORY_CHARACTERS = 24_000;
export const MAX_USER_PARTS = 4;
/** The most distinct actions one history may name. */
export const MAX_ACTION_REFERENCES = 20;
/** The most tasks of one history the model reads the records of. */
export const MAX_TASK_REFERENCES = 10;

type ChatMessage = ChatInput["messages"][number];
type ChatPart = ChatMessage["parts"][number];

const USER_PART_TYPES = new Set<ChatPart["type"]>([
	"text",
	"data-action-result",
]);

function textLength(parts: ChatPart[]): number {
	return parts.reduce(
		(total, part) => total + (part.type === "text" ? part.text.length : 0),
		0
	);
}

/** Every action id the history names, in order, without repeats. */
export function referencedActionIds(messages: ChatMessage[]): string[] {
	const ids = new Set<string>();
	for (const message of messages) {
		for (const part of message.parts) {
			if (
				part.type === "data-pending-action" ||
				part.type === "data-action-result"
			) {
				ids.add(part.data.actionId);
			}
		}
	}
	return [...ids];
}

const TASK_PART = `tool-${AGENT_TASK_TOOL_NAME}`;

/** Every subagent task the history started, newest last, without repeats. */
export function referencedTaskIds(messages: ChatMessage[]): string[] {
	const ids = new Set<string>();
	for (const message of messages) {
		for (const part of message.parts) {
			if (part.type === TASK_PART && "toolCallId" in part) {
				ids.add(part.toolCallId);
			}
		}
	}
	return [...ids].slice(-MAX_TASK_REFERENCES);
}

function checkUserMessage(
	message: ChatMessage,
	index: number,
	context: z.RefinementCtx
): void {
	if (message.parts.length > MAX_USER_PARTS) {
		context.addIssue({
			code: "custom",
			message: "Too many parts in one message.",
			path: ["messages", index, "parts"],
		});
	}
	for (const [partIndex, part] of message.parts.entries()) {
		const path = ["messages", index, "parts", partIndex];
		if (!USER_PART_TYPES.has(part.type)) {
			context.addIssue({
				code: "custom",
				message: "This part cannot come from the member.",
				path,
			});
		} else if (
			part.type === "text" &&
			(part.text.trim().length === 0 ||
				part.text.length > MAX_CHAT_MESSAGE_CHARACTERS)
		) {
			context.addIssue({ code: "custom", message: "Invalid text.", path });
		}
	}
}

function checkAssistantMessage(
	message: ChatMessage,
	index: number,
	context: z.RefinementCtx
): void {
	for (const [partIndex, part] of message.parts.entries()) {
		if (part.type === "data-action-result") {
			context.addIssue({
				code: "custom",
				message: "Only the member answers an approve card.",
				path: ["messages", index, "parts", partIndex],
			});
		}
	}
	if (textLength(message.parts) > MAX_ASSISTANT_TEXT_CHARACTERS) {
		context.addIssue({
			code: "custom",
			message: "The message is too long.",
			path: ["messages", index],
		});
	}
}

export const chatRequestSchema = chatInput.superRefine(
	({ messages }, context) => {
		if (messages.length > MAX_CHAT_MESSAGES) {
			context.addIssue({
				code: "custom",
				message: "Too many messages.",
				path: ["messages"],
			});
		}
		if (messages.at(-1)?.role !== "user") {
			context.addIssue({
				code: "custom",
				message: "The latest message must come from the user.",
				path: ["messages"],
			});
		}
		for (const [index, message] of messages.entries()) {
			if (message.role === "user") {
				checkUserMessage(message, index, context);
			} else {
				checkAssistantMessage(message, index, context);
			}
		}
		const totalText = messages.reduce(
			(total, message) => total + textLength(message.parts),
			0
		);
		if (totalText > MAX_CHAT_HISTORY_CHARACTERS) {
			context.addIssue({
				code: "custom",
				message: "The conversation is too long.",
				path: ["messages"],
			});
		}
		if (referencedActionIds(messages).length > MAX_ACTION_REFERENCES) {
			context.addIssue({
				code: "custom",
				message: "The conversation names too many changes.",
				path: ["messages"],
			});
		}
	}
);
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** The text of the member's latest turn, for the catalog search. */
export function latestUserText(messages: ChatMessage[]): string {
	const latest = messages.at(-1);
	if (latest?.role !== "user") {
		return "";
	}
	return latest.parts
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("\n")
		.trim();
}

function messageContent(message: ChatMessage): string {
	const lines: string[] = [];
	for (const part of message.parts) {
		if (part.type === "text") {
			lines.push(part.text);
		} else if (part.type === "data-action-result") {
			lines.push(
				`(I answered the approve card of action ${part.data.actionId}. Its outcome is in the server records.)`
			);
		} else if (part.type === "data-pending-action") {
			lines.push(
				`(I showed an approve card for action ${part.data.actionId}. Its state is in the server records.)`
			);
		} else if (part.type === TASK_PART && "toolCallId" in part) {
			lines.push(
				`(I started task ${part.toolCallId}. Its state and result are in the task records.)`
			);
		}
	}
	return lines.join("\n").trim();
}

/**
 * The model's history: one plain text message per turn, neighbouring turns
 * of the same role joined, empty turns left out.
 */
export function modelHistory(messages: ChatMessage[]): ModelMessage[] {
	const history: Array<{ content: string; role: "assistant" | "user" }> = [];
	for (const message of messages) {
		const content = messageContent(message);
		if (!content) {
			continue;
		}
		const previous = history.at(-1);
		if (previous?.role === message.role) {
			previous.content = `${previous.content}\n\n${content}`;
		} else {
			history.push({ role: message.role, content });
		}
	}
	return history;
}

/**
 * The server's records of the actions the history names, as the system
 * prompt carries them. Ids that are not the member's have no record and are
 * left out, so the model learns nothing about them.
 */
export function actionRecordsJson(records: ActionRecord[]): string {
	return JSON.stringify(
		records.map((record) => ({
			actionId: record.actionId,
			kind: record.kind,
			title: record.title,
			status: record.status,
			...(record.summary ? { summary: record.summary } : {}),
		}))
	);
}
