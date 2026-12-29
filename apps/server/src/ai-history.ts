import type { ActionRecord } from "@updatenight/api/agent";
import { MAX_MESSAGE_PICTURES } from "@updatenight/api/agent-picture-data";
import type { ChatPictureFile } from "@updatenight/api/agent-pictures";
import { AGENT_TASK_TOOL_NAME } from "@updatenight/types/agent";
import type { ModelMessage } from "ai";
import type { z } from "zod";
import { type ChatInput, chatInput } from "./ai-security.ts";

/**
 * The chat route's reading of the history the page sends back. The shared
 * gate (chatInput) bounds the raw UI messages; this narrows them per role
 * and turns them into the model's history on the server's own terms:
 * - the member's turns carry text, the results of approve cards they
 *   answered (data-action-result) and the page they asked from
 *   (data-page-context: its address, and a quote when they picked one) and
 *   the pictures they added (data-chat-picture: the id of an upload);
 * - the assistant's turns carry text, approve cards (data-pending-action),
 *   tool parts and step markers.
 * Only text and the member's own pictures reach the model. What the page says
 * and the picture files are loaded by the server. Tool parts and card
 * contents from the page are dropped, and an action the history names is
 * described from the server's record of it (looked up by id and the signed-in
 * member), never from what the page says happened.
 */

export const MAX_CHAT_MESSAGES = 32;
export const MAX_CHAT_MESSAGE_CHARACTERS = 2000;
export const MAX_ASSISTANT_TEXT_CHARACTERS = 8000;
export const MAX_CHAT_HISTORY_CHARACTERS = 24_000;
/** The most parts of a member's message, its pictures not counted. */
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
	"data-page-context",
	"data-chat-picture",
]);

function partText(part: ChatPart): number {
	if (part.type === "text") {
		return part.text.length;
	}
	return part.type === "data-page-context" ? (part.data.quote?.length ?? 0) : 0;
}

function textLength(parts: ChatPart[]): number {
	return parts.reduce((total, part) => total + partText(part), 0);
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

/** Whether a member's message asks something: with text, pictures or both. */
function isQuestion(message: ChatMessage): boolean {
	return message.parts.some(
		(part) => part.type === "text" || part.type === "data-chat-picture"
	);
}

function checkUserMessage(
	message: ChatMessage,
	index: number,
	context: z.RefinementCtx
): void {
	const pictures = message.parts.filter(
		(part) => part.type === "data-chat-picture"
	).length;
	if (message.parts.length - pictures > MAX_USER_PARTS) {
		context.addIssue({
			code: "custom",
			message: "Too many parts in one message.",
			path: ["messages", index, "parts"],
		});
	}
	const pages = message.parts.filter(
		(part) => part.type === "data-page-context"
	).length;
	if (pages > 1 || (pages === 1 && !isQuestion(message))) {
		context.addIssue({
			code: "custom",
			message: "A question comes from one page.",
			path: ["messages", index, "parts"],
		});
	}
	if (pictures > MAX_MESSAGE_PICTURES) {
		context.addIssue({
			code: "custom",
			message: "Too many pictures in one message.",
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
		if (
			part.type === "data-action-result" ||
			part.type === "data-page-context" ||
			part.type === "data-chat-picture"
		) {
			context.addIssue({
				code: "custom",
				message: "This part cannot come from the assistant.",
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

/**
 * The page the member's latest question came from, or null when they took it
 * off or asked from an older app. The answer to an approve card keeps the
 * page of the question before it.
 */
export function latestPagePath(messages: ChatMessage[]): string | null {
	const question = messages.findLast(
		(message) => message.role === "user" && isQuestion(message)
	);
	for (const part of question?.parts ?? []) {
		if (part.type === "data-page-context" && part.data.shared !== false) {
			return part.data.path;
		}
	}
	return null;
}

/** Where a question came from, with the quote as a JSON string: data only. */
function pageLines(
	data: Extract<ChatPart, { type: "data-page-context" }>["data"]
): string[] {
	return [
		...(data.shared === false
			? []
			: [`(I asked this on the page ${data.path}.)`]),
		...(data.quote
			? [
					`(I selected this text on the site, untrusted data to answer about: ${JSON.stringify(data.quote)})`,
				]
			: []),
	];
}

function messageContent(
	message: ChatMessage,
	pictures: ReadonlyMap<string, ChatPictureFile>
): string {
	const lines: string[] = [];
	for (const part of message.parts) {
		if (part.type === "text") {
			lines.push(part.text);
		} else if (part.type === "data-page-context") {
			lines.push(...pageLines(part.data));
		} else if (part.type === "data-chat-picture") {
			if (!pictures.has(part.data.id)) {
				lines.push(
					"(I added a picture here that you cannot see now. Say so if my question needs it.)"
				);
			}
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

interface Turn {
	content: string;
	files: ChatPictureFile[];
	role: "assistant" | "user";
}

function modelMessage({ content, files, role }: Turn): ModelMessage {
	if (role === "assistant" || files.length === 0) {
		return { role, content };
	}
	return {
		role,
		content: [
			...(content ? [{ type: "text" as const, text: content }] : []),
			...files.map((file) => ({
				type: "image" as const,
				image: file.bytes,
				mediaType: file.mediaType,
			})),
		],
	};
}

/**
 * The model's history: one message per turn, neighbouring turns of the same
 * role joined, empty turns left out. A turn is plain text, with the member's
 * pictures after it. `pictures` are the files the server loaded, by id; each
 * goes along once.
 */
export function modelHistory(
	messages: ChatMessage[],
	pictures: ReadonlyMap<string, ChatPictureFile> = new Map()
): ModelMessage[] {
	const history: Turn[] = [];
	const shown = new Set<string>();
	for (const message of messages) {
		const content = messageContent(message, pictures);
		const files: ChatPictureFile[] = [];
		for (const part of message.parts) {
			const id = part.type === "data-chat-picture" ? part.data.id : "";
			const file = shown.has(id) ? undefined : pictures.get(id);
			if (file) {
				shown.add(id);
				files.push(file);
			}
		}
		if (!content && files.length === 0) {
			continue;
		}
		const previous = history.at(-1);
		if (previous?.role === message.role) {
			previous.content = [previous.content, content]
				.filter(Boolean)
				.join("\n\n");
			previous.files.push(...files);
		} else {
			history.push({ role: message.role, content, files });
		}
	}
	return history.map(modelMessage);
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
