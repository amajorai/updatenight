import type {
	AgentDecision,
	AgentSettings,
	AgentUndoResult,
} from "@updatenight/types/agent";
import { apiBase } from "@/src/lib/api-base";
import {
	type ActionResult,
	parseActionResult,
	parseAgentSettings,
	parseUndoResult,
} from "./agent-actions";
import { type ActivityPage, parseActivityPage } from "./agent-activity";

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
	readonly signIn: boolean;
	constructor(message: string, status: number) {
		super(message);
		this.name = "AgentApiError";
		this.signIn = status === 401;
	}
}

async function call(path: string, init?: RequestInit): Promise<unknown> {
	const response = await fetch(`${apiBase()}${path}`, {
		...init,
		credentials: "include",
		headers: init?.body ? { "Content-Type": "application/json" } : undefined,
	});
	if (!response.ok) {
		throw new AgentApiError(
			response.status === 401
				? "Sign in again to continue."
				: "Couldn't reach Update Night. Try again.",
			response.status
		);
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
