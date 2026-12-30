import { formatTime, zonedDayKey } from "@updatenight/ui/lib/time-zone";
import type { UIMessage } from "ai";
import type React from "react";
import type { CustomToolRendererProps } from "./types";
import { isRecord } from "./utils/is-record";

export interface ToolPartBase {
	input?: unknown;
	output?: unknown;
	result?: unknown;
	state?: string;
	toolCallId?: string;
	type: string;
	[key: string]: unknown;
}

export interface ToolRendererProps {
	chatStatus?: string;
	nestedTools?: ToolPartBase[];
	part: ToolPartBase;
	toolRenderers?: Record<string, React.ComponentType<CustomToolRendererProps>>;
}

export function normalizeMessages(messages: UIMessage[]): UIMessage[] {
	let changed = false;
	const normalized = messages.map((message) => {
		if (Array.isArray(message.parts) && message.parts.length > 0) {
			return message;
		}
		const raw = message as { content?: string; text?: string };
		const content = raw.content ?? raw.text;
		if (typeof content !== "string" || !content) {
			return message;
		}
		changed = true;
		return {
			...message,
			parts: [{ type: "text", text: content }],
		} as UIMessage;
	});
	return changed ? normalized : messages;
}

export function getLastAssistantHasContent(messages: UIMessage[]) {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const msg = messages[i];
		if (msg?.role !== "assistant") {
			continue;
		}
		return (msg.parts ?? []).some((part) => {
			if (isTextPart(part)) {
				return part.text.trim().length > 0;
			}
			return isV5ToolPart(part);
		});
	}
	return false;
}

/** The answer is on its way and has no words yet; a stopped one is not. */
export function isAnswerPending(messages: UIMessage[], isStreaming: boolean) {
	return (
		isStreaming &&
		messages.length > 0 &&
		(messages.at(-1)?.role === "user" || !getLastAssistantHasContent(messages))
	);
}

/**
 * Where the list scrolls to after a question, so that question and the start
 * of its answer are both in sight: the question at the top, or the end of a
 * long one in the upper part.
 */
export function questionScrollTop({
	height,
	room,
	top,
}: {
	height: number;
	room: number;
	top: number;
}) {
	return top + Math.max(height - room * 0.4, -12);
}

export function getLastUserMessageId(messages: UIMessage[]) {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const msg = messages[i];
		if (msg?.role === "user") {
			return msg.id;
		}
	}
	return null;
}

export function isTextPart(
	part: unknown
): part is { type: "text"; text: string } {
	return (
		isRecord(part) && part.type === "text" && typeof part.text === "string"
	);
}

export function isErrorPart(
	part: unknown
): part is { type: "error"; title?: string; message: string } {
	return (
		isRecord(part) && part.type === "error" && typeof part.message === "string"
	);
}

export function isV5ToolPart(part: unknown): part is ToolPartBase {
	if (!isRecord(part)) {
		return false;
	}
	const partType = part.type;
	return (
		partType === "dynamic-tool" ||
		(typeof partType === "string" && partType.startsWith("tool-"))
	);
}

export function getTextFromParts(parts: unknown[], joiner: string): string {
	return parts
		.filter(isTextPart)
		.map((part) => part.text)
		.join(joiner);
}

/** The time of a message from today, else its day, in the viewer's zone. */
export function formatTimestamp(date: Date, now: Date, zone: string): string {
	const today = zonedDayKey(date, zone) === zonedDayKey(now, zone);
	return formatTime(date, today ? "time" : "shortDate", zone);
}

export function groupMessagesIntoTurns(messages: UIMessage[]) {
	const turns: { userMsg?: UIMessage; assistantMsgs: UIMessage[] }[] = [];
	let current: { userMsg?: UIMessage; assistantMsgs: UIMessage[] } | null =
		null;

	for (const msg of messages) {
		if (msg.role === "user") {
			if (current) {
				turns.push(current);
			}
			current = { userMsg: msg, assistantMsgs: [] };
		} else if (msg.role === "assistant") {
			if (!current) {
				current = { assistantMsgs: [] };
			}
			current.assistantMsgs.push(msg);
		}
	}
	if (current) {
		turns.push(current);
	}
	return turns;
}
