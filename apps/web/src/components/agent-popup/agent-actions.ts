/**
 * The pure half of the agent popup: reading the pending actions the chat
 * stream carries, the answers of the action route, the activity log and the
 * setting, and the state a spent action settles into. Nothing here touches
 * the page, so all of it is tested on its own (agent-actions.test.ts).
 */

import {
	ACTION_RESULT_PART,
	type ActionResultData,
	AGENT_ACTION_KINDS,
	AGENT_DECISION_STATUSES,
	type AgentActionKind,
	type AgentChange,
	type AgentDecisionResult,
	type AgentDecisionStatus,
	type AgentUndoResult,
	PENDING_ACTION_PART,
} from "@updatenight/types/agent";

export { ACTION_RESULT_PART, PENDING_ACTION_PART };
/** The tool part a pending action becomes, so it renders where tools sit. */
export const PENDING_ACTION_TOOL = "tool-un-pending-action";

export const ACTION_KINDS = AGENT_ACTION_KINDS;
export type ActionKind = AgentActionKind;

export type ActionChange = AgentChange;

export interface PendingAction {
	actionId: string;
	changes: ActionChange[];
	/** ISO date; null when the server sent none (the card never expires here). */
	expiresAt: string | null;
	kind: ActionKind;
	title: string;
	undo: boolean;
}

export const ACTION_STATUSES = AGENT_DECISION_STATUSES;
export type ActionStatus = AgentDecisionStatus;

export type ActionResult = AgentDecisionResult;

/** What a card shows once its action is spent, kept across reloads. */
export interface SettledAction {
	/** When it settled, as an ISO date. */
	at: string;
	status: ActionStatus | "undone";
	summary: string;
	undoId?: string;
}

export type SettledTone = "done" | "cancelled" | "expired" | "undone";

export interface SettledLine {
	text: string;
	tone: SettledTone;
	/** Set when the Undo pill shows. */
	undoId?: string;
}

export const EXPIRED_LINE = "This request expired. Ask again.";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
	if (typeof value === "string") {
		return value;
	}
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	return;
}

function isoDate(value: unknown): string | null {
	if (typeof value !== "string" && typeof value !== "number") {
		return null;
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseChange(value: unknown): ActionChange | null {
	if (!isRecord(value)) {
		return null;
	}
	const label = text(value.label)?.trim();
	const after = text(value.after);
	if (!label || after === undefined) {
		return null;
	}
	const before = text(value.before);
	return before === undefined ? { label, after } : { label, before, after };
}

/**
 * A pending action from the stream, or null when the part is not one. The
 * data of a `data-pending-action` part and the output of a tool both pass.
 */
export function parsePendingAction(value: unknown): PendingAction | null {
	if (!isRecord(value)) {
		return null;
	}
	const actionId = text(value.actionId)?.trim();
	const kind = value.kind;
	const title = text(value.title)?.trim();
	if (
		!(actionId && title) ||
		typeof kind !== "string" ||
		!(ACTION_KINDS as readonly string[]).includes(kind)
	) {
		return null;
	}
	const changes = Array.isArray(value.changes)
		? value.changes
				.map(parseChange)
				.filter((change): change is ActionChange => change !== null)
		: [];
	return {
		actionId,
		changes,
		expiresAt: isoDate(value.expiresAt),
		kind: kind as ActionKind,
		title,
		undo: value.undo === true,
	};
}

/** The answer of POST /api/agent/actions/:id, or null when it is not one. */
export function parseActionResult(value: unknown): ActionResult | null {
	if (!isRecord(value)) {
		return null;
	}
	const status = value.status;
	if (
		typeof status !== "string" ||
		!(ACTION_STATUSES as readonly string[]).includes(status)
	) {
		return null;
	}
	const undoId = text(value.undoId)?.trim();
	return {
		status: status as ActionStatus,
		summary: text(value.summary)?.trim() ?? "",
		...(undoId ? { undoId } : {}),
	};
}

export function isExpired(action: PendingAction, now: number): boolean {
	return action.expiresAt !== null && Date.parse(action.expiresAt) <= now;
}

/** A card shows its buttons only while nothing has settled it. */
export function cardState(
	action: PendingAction,
	settled: SettledAction | undefined,
	now: number
): { phase: "pending" } | { phase: "settled"; settled: SettledAction } {
	if (settled) {
		return { phase: "settled", settled };
	}
	if (isExpired(action, now)) {
		return {
			phase: "settled",
			settled: {
				at: action.expiresAt ?? new Date(now).toISOString(),
				status: "expired",
				summary: "",
			},
		};
	}
	return { phase: "pending" };
}

/** What the server answered, as the card keeps it. */
export function settleFromResult(
	result: ActionResult,
	now: number
): SettledAction {
	return {
		at: new Date(now).toISOString(),
		status: result.status,
		summary: result.summary,
		...(result.status === "done" && result.undoId
			? { undoId: result.undoId }
			: {}),
	};
}

/** The one line a spent card collapses into. */
export function settledLine(
	settled: SettledAction,
	action: Pick<PendingAction, "title">
): SettledLine {
	switch (settled.status) {
		case "done":
			return {
				text: settled.summary || "Done",
				tone: "done",
				...(settled.undoId ? { undoId: settled.undoId } : {}),
			};
		case "cancelled":
			return { text: "Cancelled", tone: "cancelled" };
		case "undone":
			return {
				text: `${settled.summary || action.title}. Undone`,
				tone: "undone",
			};
		default:
			return { text: EXPIRED_LINE, tone: "expired" };
	}
}

/** Whether the model hears about this result (spent or expired ones it does not). */
export function shouldTellModel(result: ActionResult): boolean {
	return result.status === "done" || result.status === "cancelled";
}

/** The words the chat sends back so the model sees what the member chose. */
export function resultMessageText(
	action: Pick<PendingAction, "title">,
	result: ActionResult
): string {
	if (result.status === "done") {
		const summary = result.summary ? ` ${result.summary}` : "";
		return `I approved "${action.title}".${summary}`.trim();
	}
	return `I cancelled "${action.title}".`;
}

// Settled actions are kept in the browser, so a reload or a second card for
// the same action shows the line and never the buttons again.
export const SETTLED_STORAGE_KEY = "updatenight:agent-settled-actions";
const SETTLED_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const SETTLED_MAX = 200;

export type SettledStore = Record<string, SettledAction>;

function parseSettled(value: unknown): SettledAction | null {
	if (!isRecord(value)) {
		return null;
	}
	const status = value.status;
	const at = isoDate(value.at);
	if (
		!at ||
		typeof status !== "string" ||
		!([...ACTION_STATUSES, "undone"] as string[]).includes(status)
	) {
		return null;
	}
	const undoId = text(value.undoId);
	return {
		at,
		status: status as SettledAction["status"],
		summary: text(value.summary) ?? "",
		...(undoId ? { undoId } : {}),
	};
}

export function parseSettledStore(raw: string | null): SettledStore {
	if (!raw) {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) {
			return {};
		}
		const store: SettledStore = {};
		for (const [id, value] of Object.entries(parsed)) {
			const settled = parseSettled(value);
			if (settled) {
				store[id] = settled;
			}
		}
		return store;
	} catch {
		return {};
	}
}

/** The store with one more settled action, old and surplus ones dropped. */
export function putSettled(
	store: SettledStore,
	actionId: string,
	settled: SettledAction,
	now: number
): SettledStore {
	const entries = Object.entries({ ...store, [actionId]: settled })
		.filter(([, value]) => now - Date.parse(value.at) < SETTLED_KEEP_MS)
		.sort(([, a], [, b]) => Date.parse(b.at) - Date.parse(a.at))
		.slice(0, SETTLED_MAX);
	return Object.fromEntries(entries);
}

interface MessageLike {
	id: string;
	metadata?: unknown;
	parts: unknown[];
	role: string;
}

/**
 * The messages with every pending-action data part turned into a tool part,
 * so the chat's own parts renderer draws the card where the tool call sits.
 * Parts that do not read as an action are dropped. Unchanged messages keep
 * their identity, so memoised rows do not draw again.
 */
export function withPendingActionParts<M extends MessageLike>(
	messages: M[]
): M[] {
	let changed = false;
	const next = messages.map((message) => {
		if (!message.parts.some((part) => partType(part) === PENDING_ACTION_PART)) {
			return message;
		}
		changed = true;
		const parts: unknown[] = [];
		for (const part of message.parts) {
			if (partType(part) !== PENDING_ACTION_PART) {
				parts.push(part);
				continue;
			}
			const action = parsePendingAction((part as { data?: unknown }).data);
			if (action) {
				parts.push({
					type: PENDING_ACTION_TOOL,
					toolCallId: `pending-action-${action.actionId}`,
					state: "output-available",
					input: {},
					output: action,
				});
			}
		}
		return { ...message, parts } as M;
	});
	return changed ? next : messages;
}

function partType(part: unknown): string | undefined {
	return isRecord(part) && typeof part.type === "string"
		? part.type
		: undefined;
}

/** Every pending action in the chat, latest part per action id. */
export function pendingActionsIn(messages: MessageLike[]): PendingAction[] {
	const byId = new Map<string, PendingAction>();
	for (const message of messages) {
		for (const part of message.parts) {
			if (partType(part) !== PENDING_ACTION_PART) {
				continue;
			}
			const action = parsePendingAction((part as { data?: unknown }).data);
			if (action) {
				byId.set(action.actionId, action);
			}
		}
	}
	return [...byId.values()];
}

/** True while some action in the chat still waits for the member. */
export function isWaitingForApproval(
	messages: MessageLike[],
	settled: SettledStore,
	now: number
): boolean {
	return pendingActionsIn(messages).some(
		(action) =>
			cardState(action, settled[action.actionId], now).phase === "pending"
	);
}

/**
 * The parts of the message that tells the model what the member chose: the
 * words, then the `data-action-result` part the server checks against its
 * own record of the action.
 */
export function actionResultParts(
	action: Pick<PendingAction, "actionId" | "title">,
	result: ActionResult
): [
	{ type: "text"; text: string },
	{ type: typeof ACTION_RESULT_PART; data: ActionResultData },
] {
	return [
		{ type: "text", text: resultMessageText(action, result) },
		{
			type: ACTION_RESULT_PART,
			data: {
				actionId: action.actionId,
				status: result.status,
				...(result.summary ? { summary: result.summary } : {}),
			},
		},
	];
}

/** True for a message the popup sent back for the model; it stays hidden. */
export function isActionResultMessage(message: { parts: unknown[] }): boolean {
	return message.parts.some((part) => partType(part) === ACTION_RESULT_PART);
}

/** The answer of POST /api/agent/activity/:id/undo, or null when it is not one. */
export function parseUndoResult(value: unknown): AgentUndoResult | null {
	if (
		!isRecord(value) ||
		(value.status !== "undone" && value.status !== "used")
	) {
		return null;
	}
	return { status: value.status, summary: text(value.summary)?.trim() ?? "" };
}

// Activity log ---------------------------------------------------------------

export interface ActivityItem {
	createdAt: string;
	id: string;
	kind: ActionKind;
	summary: string;
	undo: boolean;
	undone: boolean;
}

export interface ActivityPage {
	items: ActivityItem[];
	nextCursor: string | null;
}

function parseActivityItem(value: unknown): ActivityItem | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id ?? value._id)?.trim();
	const summary = text(value.summary ?? value.sentence ?? value.title)?.trim();
	const createdAt = isoDate(value.createdAt ?? value.at);
	const kind = value.kind;
	if (!(id && summary && createdAt)) {
		return null;
	}
	return {
		createdAt,
		id,
		kind: (ACTION_KINDS as readonly unknown[]).includes(kind)
			? (kind as ActionKind)
			: "update",
		summary,
		undo:
			value.canUndo === true || value.undo === true || value.undoable === true,
		undone: value.undone === true || isoDate(value.undoneAt) !== null,
	};
}

/** GET /api/agent/activity; an array or `{ items, nextCursor }` both read. */
export function parseActivityPage(value: unknown): ActivityPage {
	const list = Array.isArray(value)
		? value
		: isRecord(value) && Array.isArray(value.items)
			? value.items
			: [];
	const cursor = isRecord(value) ? text(value.nextCursor ?? value.cursor) : "";
	return {
		items: list
			.map(parseActivityItem)
			.filter((item): item is ActivityItem => item !== null),
		nextCursor: cursor ? cursor : null,
	};
}

export interface ActivityGroup {
	items: ActivityItem[];
	label: "Today" | "Earlier";
}

function sameDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

/** Newest first, in Today and Earlier; empty groups are left out. */
export function groupActivity(
	items: ActivityItem[],
	now: number
): ActivityGroup[] {
	const today = new Date(now);
	const sorted = [...items].sort(
		(a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
	);
	const groups: ActivityGroup[] = [
		{
			label: "Today",
			items: sorted.filter((item) => sameDay(new Date(item.createdAt), today)),
		},
		{
			label: "Earlier",
			items: sorted.filter((item) => !sameDay(new Date(item.createdAt), today)),
		},
	];
	return groups.filter((group) => group.items.length > 0);
}

/** GET /api/agent/settings. Asking is the default, also when unreadable. */
export function parseAgentSettings(value: unknown): {
	askBeforeWrites: boolean;
} {
	return {
		askBeforeWrites: !(isRecord(value) && value.askBeforeWrites === false),
	};
}
