import type {
	AgentDecision,
	AgentSettings,
	AgentTaskView,
	AgentUndoResult,
} from "@updatenight/types/agent";
import type { UIMessage } from "ai";
import { apiBase } from "@/src/lib/api-base";
import {
	type ActionResult,
	parseActionResult,
	parseAgentSettings,
	parseUndoResult,
} from "./agent-actions";
import { type ActivityPage, parseActivityPage } from "./agent-activity";
import { parseTaskView } from "./agent-steps-data";

/**
 * The agent routes live on the API server next to the chat route, with the
 * same origin rules and the member's session cookie.
 */
export function agentChatUrl(): string {
	// In the browser /ai is the web app's own page; next.config.ts forwards
	// /api/ai-chat to the API server's /ai.
	return typeof window === "undefined"
		? `${apiBase()}/ai`
		: `${apiBase()}/api/ai-chat`;
}

/** A failed call; `signIn` when the session is gone. */
export class AgentApiError extends Error {
	readonly notFound: boolean;
	readonly signIn: boolean;
	constructor(message: string, status: number) {
		super(message);
		this.name = "AgentApiError";
		this.notFound = status === 404;
		this.signIn = status === 401;
	}
}

/** What to say about a failed call: the server's own reason when it refused. */
async function failureText(response: Response): Promise<string> {
	if (response.status === 401) {
		return "Sign in again to continue.";
	}
	if (response.status === 409 || response.status === 429) {
		const body: { error?: unknown } | null = await response
			.json()
			.catch(() => null);
		if (typeof body?.error === "string" && body.error) {
			return body.error;
		}
	}
	return "Couldn't reach Update Night. Try again.";
}

async function call(path: string, init?: RequestInit): Promise<unknown> {
	const response = await fetch(`${apiBase()}${path}`, {
		...init,
		credentials: "include",
		headers: init?.body ? { "Content-Type": "application/json" } : undefined,
	});
	if (!response.ok) {
		throw new AgentApiError(await failureText(response), response.status);
	}
	return response.json().catch(() => null);
}

export async function decideAction(
	actionId: string,
	decision: AgentDecision
): Promise<ActionResult> {
	const body = await call(
		`/api/agent/actions/${encodeURIComponent(actionId)}`,
		{ method: "POST", body: JSON.stringify({ decision }) }
	);
	const result = parseActionResult(body);
	if (!result) {
		throw new AgentApiError("Couldn't reach Update Night. Try again.", 502);
	}
	return result;
}

export async function undoActivity(id: string): Promise<AgentUndoResult> {
	const body = await call(
		`/api/agent/activity/${encodeURIComponent(id)}/undo`,
		{
			method: "POST",
			body: "{}",
		}
	);
	const result = parseUndoResult(body);
	if (!result) {
		throw new AgentApiError("Couldn't reach Update Night. Try again.", 502);
	}
	return result;
}

export async function fetchActivity(
	cursor: string | null
): Promise<ActivityPage> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
	return parseActivityPage(await call(`/api/agent/activity${query}`));
}

export async function fetchAgentSettings(): Promise<AgentSettings> {
	return parseAgentSettings(await call("/api/agent/settings"));
}

export async function saveAgentSettings(
	askBeforeWrites: boolean
): Promise<AgentSettings> {
	return parseAgentSettings(
		await call("/api/agent/settings", {
			method: "PATCH",
			body: JSON.stringify({ askBeforeWrites }),
		})
	);
}

/** A saved chat as the history list shows it. */
export interface ConversationSummary {
	id: string;
	messageCount: number;
	title: string;
	updatedAt: string;
}

export interface ConversationPage {
	items: ConversationSummary[];
	nextCursor: string | null;
}

export interface Conversation extends ConversationSummary {
	messages: UIMessage[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSummary(value: unknown): ConversationSummary | null {
	if (
		!(
			isRecord(value) &&
			typeof value.id === "string" &&
			typeof value.title === "string" &&
			typeof value.updatedAt === "string"
		)
	) {
		return null;
	}
	return {
		id: value.id,
		messageCount:
			typeof value.messageCount === "number" ? value.messageCount : 0,
		title: value.title,
		updatedAt: value.updatedAt,
	};
}

function unreadable(): AgentApiError {
	return new AgentApiError("Couldn't reach Update Night. Try again.", 502);
}

export async function fetchConversations(
	cursor: string | null
): Promise<ConversationPage> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
	const body = await call(`/api/agent/conversations${query}`);
	if (!(isRecord(body) && Array.isArray(body.items))) {
		throw unreadable();
	}
	return {
		items: body.items.flatMap((item) => parseSummary(item) ?? []),
		nextCursor: typeof body.nextCursor === "string" ? body.nextCursor : null,
	};
}

/** A saved chat with its messages; null when there is none by that id. */
export async function fetchConversation(
	id: string
): Promise<Conversation | null> {
	let body: unknown;
	try {
		body = await call(`/api/agent/conversations/${encodeURIComponent(id)}`);
	} catch (error) {
		if (error instanceof AgentApiError && error.notFound) {
			return null;
		}
		throw error;
	}
	const summary = parseSummary(body);
	if (!(summary && isRecord(body) && Array.isArray(body.messages))) {
		throw unreadable();
	}
	return { ...summary, messages: body.messages as UIMessage[] };
}

export async function renameConversation(
	id: string,
	title: string
): Promise<ConversationSummary> {
	const summary = parseSummary(
		await call(`/api/agent/conversations/${encodeURIComponent(id)}`, {
			method: "PATCH",
			body: JSON.stringify({ title }),
		})
	);
	if (!summary) {
		throw unreadable();
	}
	return summary;
}

/** A task the chat handed to a subagent; null when there is none by that id. */
export async function fetchTask(taskId: string): Promise<AgentTaskView | null> {
	let body: unknown;
	try {
		body = await call(`/api/agent/tasks/${encodeURIComponent(taskId)}`);
	} catch (error) {
		if (error instanceof AgentApiError && error.notFound) {
			return null;
		}
		throw error;
	}
	const task = parseTaskView(body);
	if (!task) {
		throw unreadable();
	}
	return task;
}

export async function deleteConversation(id: string): Promise<void> {
	try {
		await call(`/api/agent/conversations/${encodeURIComponent(id)}`, {
			method: "DELETE",
		});
	} catch (error) {
		// Already gone is what Delete wants.
		if (!(error instanceof AgentApiError && error.notFound)) {
			throw error;
		}
	}
}
