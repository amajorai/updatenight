import {
	type AgentActionKind,
	type AgentActionState,
	type AgentActivityItem,
	type AgentActivityPage,
	type AgentDecision,
	type AgentDecisionResult,
	type AgentSettings,
	type AgentUndoResult,
	type AgentWriteToolName,
	type AgentWriteToolOutput,
	NO_ASK_WRITE_TOOLS,
	type PendingActionData,
} from "@updatenight/types/agent";
import {
	ACTION_TTL_MS,
	ACTIVITY_PAGE_SIZE,
	AgentConflictError,
	AgentCursorError,
	AgentNotFoundError,
} from "./agent-contract.ts";
import type {
	AgentStore,
	StoredAction,
	StoredActivity,
} from "./agent-store.ts";
import { AgentToolRefusal, type AgentWriteTools } from "./agent-tools.ts";

/**
 * The agent's write flow, on top of a store and the write tools:
 * - proposeWrite: a tool call of the model. The tool prepares the change and
 *   the service stores it as a pending action for the member to approve, or
 *   applies it at once when the member turned asking off and the tool is
 *   one of NO_ASK_WRITE_TOOLS (saving a tool). Posts and edits always ask.
 * - decide: the member's answer. A single conditional claim makes it single
 *   use; only then does the change run.
 * - undo: reverses a change once, from the activity log.
 * Every step takes the signed-in user's id from the caller (the session) and
 * passes it to the store and the tool; no id the browser or the model sends
 * can name another account.
 */

export interface AgentServiceDeps {
	/** Takes one agent write from the user's budget; false when it is used up. */
	admit(userId: string): Promise<boolean>;
	now?: () => Date;
	store: AgentStore;
	tools: AgentWriteTools;
}

export interface Proposal {
	/** The approve card for the chat, or null when nothing waits. */
	card: PendingActionData | null;
	output: AgentWriteToolOutput;
}

/** What the server knows of an action the chat history names. */
export interface ActionRecord {
	actionId: string;
	kind: AgentActionKind;
	status: AgentActionState;
	summary: string | null;
	title: string;
}

export const CANCELLED_SUMMARY = "Cancelled. Nothing changed.";
export const EXPIRED_SUMMARY =
	"This request expired, so nothing changed. Ask again if you still want it.";
export const OVER_BUDGET =
	"You have asked for a lot of changes in the last hour. Try again later.";
const FAILED_SUMMARY = "Something went wrong while making this change.";

function activityItem(row: StoredActivity): AgentActivityItem {
	return {
		id: row.id,
		kind: row.kind,
		sentence: row.sentence,
		createdAt: row.createdAt.toISOString(),
		undoneAt: row.undoneAt ? row.undoneAt.toISOString() : null,
		canUndo: row.undo !== null && row.undoneAt === null,
	};
}

function usedResult(action: StoredAction): AgentDecisionResult {
	const result = action.result;
	const summary =
		result?.summary ??
		(action.status === "cancelled"
			? CANCELLED_SUMMARY
			: "This request was already answered.");
	return {
		status: "used",
		summary,
		...(result?.undoable && result.activityId
			? { undoId: result.activityId }
			: {}),
	};
}

export function createAgentService(deps: AgentServiceDeps) {
	const { admit, store, tools } = deps;
	const now = deps.now ?? (() => new Date());

	async function applyClaimed(
		action: StoredAction
	): Promise<AgentDecisionResult> {
		const tool = tools[action.tool];
		let applied: Awaited<ReturnType<typeof tool.apply>>;
		try {
			applied = await tool.apply(action.userId, action.args);
		} catch (error) {
			if (error instanceof AgentToolRefusal && error.retry) {
				await store.releaseAction(action.userId, action.id);
				throw new AgentConflictError(error.message, true);
			}
			const refused = error instanceof AgentToolRefusal;
			await store.failAction(action.userId, action.id, {
				summary: refused ? error.message : FAILED_SUMMARY,
				undoable: false,
			});
			throw refused ? new AgentConflictError(error.message) : error;
		}
		const activity = await store.recordActivity({
			userId: action.userId,
			kind: action.kind,
			tool: action.tool,
			actionId: action.id,
			sentence: applied.sentence,
			entity: applied.entity,
			undo: applied.undo,
		});
		const undoable = applied.undo !== null;
		await store.settleAction(action.userId, action.id, {
			summary: applied.summary,
			activityId: activity.id,
			undoable,
		});
		return {
			status: "done",
			summary: applied.summary,
			...(undoable ? { undoId: activity.id } : {}),
		};
	}

	// The answer for an action that could not be claimed.
	async function unclaimed(
		userId: string,
		actionId: string,
		at: Date
	): Promise<AgentDecisionResult> {
		const action = await store.findAction(userId, actionId);
		if (!action) {
			throw new AgentNotFoundError();
		}
		if (action.status === "pending") {
			if (action.expiresAt.getTime() > at.getTime()) {
				// Put back by a change that may retry, between the two reads.
				throw new AgentConflictError(
					"This change is busy. Try again in a moment.",
					true
				);
			}
			await store.expireAction(userId, actionId, at);
			return { status: "expired", summary: EXPIRED_SUMMARY };
		}
		if (action.status === "expired") {
			return { status: "expired", summary: EXPIRED_SUMMARY };
		}
		return usedResult(action);
	}

	async function decide(
		userId: string,
		actionId: string,
		decision: AgentDecision
	): Promise<AgentDecisionResult> {
		const at = now();
		const claimed = await store.claimAction(
			userId,
			actionId,
			decision === "approve" ? "done" : "cancelled",
			at
		);
		if (!claimed) {
			return unclaimed(userId, actionId, at);
		}
		if (decision === "cancel") {
			return { status: "cancelled", summary: CANCELLED_SUMMARY };
		}
		return applyClaimed(claimed);
	}

	async function proposeWrite(
		userId: string,
		toolName: AgentWriteToolName,
		input: unknown
	): Promise<Proposal> {
		const tool = tools[toolName];
		const settings = await store.getSettings(userId);
		let prepared: Awaited<ReturnType<typeof tool.prepare>>;
		try {
			prepared = await tool.prepare(userId, input);
		} catch (error) {
			if (error instanceof AgentToolRefusal) {
				return {
					card: null,
					output: { status: "refused", message: error.message },
				};
			}
			throw error;
		}
		if (!(await admit(userId))) {
			return {
				card: null,
				output: { status: "refused", message: OVER_BUDGET },
			};
		}
		const action = await store.createAction({
			userId,
			kind: tool.kind,
			tool: tool.name,
			args: prepared.args,
			title: prepared.title,
			changes: prepared.changes,
			undo: prepared.undo,
			expiresAt: new Date(now().getTime() + ACTION_TTL_MS),
		});
		if (!settings.askBeforeWrites && NO_ASK_WRITE_TOOLS.includes(toolName)) {
			try {
				const done = await decide(userId, action.id, "approve");
				return {
					card: null,
					output: {
						status: "done",
						actionId: action.id,
						summary: done.summary,
						...(done.undoId ? { undoId: done.undoId } : {}),
					},
				};
			} catch (error) {
				if (error instanceof AgentConflictError) {
					return {
						card: null,
						output: { status: "refused", message: error.message },
					};
				}
				throw error;
			}
		}
		return {
			card: {
				actionId: action.id,
				kind: action.kind,
				title: action.title,
				changes: action.changes,
				undo: action.undo,
				expiresAt: action.expiresAt.toISOString(),
			},
			output: { status: "pending", actionId: action.id, title: action.title },
		};
	}

	async function undo(
		userId: string,
		activityId: string
	): Promise<AgentUndoResult> {
		if (!(await admit(userId))) {
			throw new AgentConflictError(OVER_BUDGET, true);
		}
		const claimed = await store.claimUndo(userId, activityId, now());
		if (!claimed) {
			const row = await store.findActivity(userId, activityId);
			if (!row) {
				throw new AgentNotFoundError();
			}
			if (row.undo === null) {
				throw new AgentConflictError("This change cannot be undone.");
			}
			return { status: "used", summary: "This change was already undone." };
		}
		try {
			const summary = await tools[claimed.tool].undo(userId, claimed.undo);
			return { status: "undone", summary };
		} catch (error) {
			// The change was not reversed, so the row may be undone again.
			await store.releaseUndo(userId, activityId);
			if (error instanceof AgentToolRefusal) {
				throw new AgentConflictError(error.message, error.retry);
			}
			throw error;
		}
	}

	async function listActivity(
		userId: string,
		cursor?: string
	): Promise<AgentActivityPage> {
		let before: StoredActivity | null = null;
		if (cursor) {
			before = await store.findActivity(userId, cursor);
			if (!before) {
				throw new AgentCursorError();
			}
		}
		const rows = await store.listActivity(
			userId,
			before,
			ACTIVITY_PAGE_SIZE + 1
		);
		const page = rows.slice(0, ACTIVITY_PAGE_SIZE);
		const last = page.at(-1);
		return {
			items: page.map(activityItem),
			nextCursor: rows.length > ACTIVITY_PAGE_SIZE && last ? last.id : null,
		};
	}

	async function describeActions(
		userId: string,
		actionIds: string[]
	): Promise<ActionRecord[]> {
		const actions = await store.findActions(userId, actionIds);
		const at = now().getTime();
		return actions.map((action) => ({
			actionId: action.id,
			kind: action.kind,
			// A pending action past its time reads as expired, as decide answers.
			status:
				action.status === "pending" && action.expiresAt.getTime() <= at
					? "expired"
					: action.status,
			summary: action.result?.summary ?? null,
			title: action.title,
		}));
	}

	return {
		decide,
		describeActions,
		getSettings: (userId: string): Promise<AgentSettings> =>
			store.getSettings(userId),
		listActivity,
		proposeWrite,
		setSettings: (
			userId: string,
			settings: AgentSettings
		): Promise<AgentSettings> => store.setSettings(userId, settings),
		undo,
	};
}

export type AgentService = ReturnType<typeof createAgentService>;
