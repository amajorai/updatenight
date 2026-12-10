/**
 * The contract between the Update Night agent (the chat popup) and the
 * server: what a change the agent wants to make looks like, how the member
 * answers it, and what the activity log and the setting return. The server
 * validates every one of these shapes with zod in packages/api
 * (lib/agent/agent-contract.ts), built on the constants below.
 */

/** What a change does, as the approve card and the activity rows show it. */
export const AGENT_ACTION_KINDS = [
	"create",
	"update",
	"delete",
	"account",
] as const;
export type AgentActionKind = (typeof AGENT_ACTION_KINDS)[number];

/**
 * The life of a pending action in the database. "failed" is internal: the
 * change ran into an unexpected error after it was approved.
 */
export const AGENT_ACTION_STATES = [
	"pending",
	"done",
	"cancelled",
	"expired",
	"failed",
] as const;
export type AgentActionState = (typeof AGENT_ACTION_STATES)[number];

/** The member's answer on an approve card. */
export const AGENT_DECISIONS = ["approve", "cancel"] as const;
export type AgentDecision = (typeof AGENT_DECISIONS)[number];

/** What `POST /api/agent/actions/:actionId` answers. */
export const AGENT_DECISION_STATUSES = [
	"done",
	"cancelled",
	"expired",
	"used",
] as const;
export type AgentDecisionStatus = (typeof AGENT_DECISION_STATUSES)[number];

/** The tools that change something for the member. */
export const AGENT_WRITE_TOOL_NAMES = [
	"postUpdate",
	"editPost",
	"deletePost",
	"saveTool",
	"unsaveTool",
	"changeDisplayName",
] as const;
export type AgentWriteToolName = (typeof AGENT_WRITE_TOOL_NAMES)[number];

/**
 * The only changes that "Don't ask before changes" lets run without a card:
 * private to the member and easy to undo. Everything else, including posts
 * other members see, always waits for the member's approval, so text the
 * agent reads in the catalog cannot publish in the member's name.
 */
export const NO_ASK_WRITE_TOOLS: readonly AgentWriteToolName[] = ["saveTool"];

/** The tools that only read, and run without asking. */
export const AGENT_READ_TOOL_NAMES = [
	"searchCatalog",
	"findSavedTools",
] as const;
export type AgentReadToolName = (typeof AGENT_READ_TOOL_NAMES)[number];

export const AGENT_TOOL_NAMES = [
	...AGENT_WRITE_TOOL_NAMES,
	...AGENT_READ_TOOL_NAMES,
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

/** The custom data part of the chat stream that carries an approve card. */
export const PENDING_ACTION_PART = "data-pending-action";
/**
 * The data part of the member's follow-up chat turn after an approve card
 * was answered. The server reads only `actionId` from it and looks the
 * outcome up in the database.
 */
export const ACTION_RESULT_PART = "data-action-result";

/** One row of "What will change" on the approve card. */
export interface AgentChange {
	after: string;
	before?: string;
	label: string;
}

/** The data of a `data-pending-action` stream part. */
export interface PendingActionData {
	actionId: string;
	changes: AgentChange[];
	/** ISO time after which the action can no longer be approved. */
	expiresAt: string;
	kind: AgentActionKind;
	title: string;
	/** True when the change can be undone from the activity log. */
	undo: boolean;
}

/** The data of a `data-action-result` part the UI posts back into the chat. */
export interface ActionResultData {
	actionId: string;
	/** What the UI was told. The server ignores it and reads its own record. */
	status?: AgentDecisionStatus;
	summary?: string;
}

/** The answer of `POST /api/agent/actions/:actionId`. */
export interface AgentDecisionResult {
	status: AgentDecisionStatus;
	summary: string;
	/** The activity id to undo the change with, when it can be undone. */
	undoId?: string;
}

/** The answer of `POST /api/agent/activity/:id/undo`. */
export interface AgentUndoResult {
	status: "undone" | "used";
	summary: string;
}

/** What a write tool hands back to the model and shows as the tool output. */
export type AgentWriteToolOutput =
	| { status: "pending"; actionId: string; title: string }
	| { status: "done"; actionId: string; summary: string; undoId?: string }
	| { status: "refused"; message: string };

/** One row of the activity log. */
export interface AgentActivityItem {
	canUndo: boolean;
	createdAt: string;
	id: string;
	kind: AgentActionKind;
	sentence: string;
	undoneAt: string | null;
}

/** A page of `GET /api/agent/activity`, newest first. */
export interface AgentActivityPage {
	items: AgentActivityItem[];
	/** Pass as `cursor` for the next page; null on the last page. */
	nextCursor: string | null;
}

/** `GET` and `PATCH /api/agent/settings`. */
export interface AgentSettings {
	/** False when the member turned on "Don't ask before changes". */
	askBeforeWrites: boolean;
}
