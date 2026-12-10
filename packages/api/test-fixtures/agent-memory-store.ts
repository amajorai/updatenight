// biome-ignore-all lint/suspicious/useAwait: every method of an AgentStore returns a promise, as the MongoDB store's do, and none here has anything to wait for
import type { AgentSettings } from "@updatenight/types/agent";
import type {
	ActionResult,
	AgentStore,
	NewAction,
	NewActivity,
	StoredAction,
	StoredActivity,
} from "../src/lib/agent/agent-store.ts";

// An AgentStore kept in memory, with the same owner filters and the same
// single-use claims as the MongoDB store, for unit tests of the agent
// service. Ids are 24 hex characters that grow with each row, so the
// activity order matches MongoDB's.

export function memoryAgentStore(): AgentStore & {
	actions: Map<string, StoredAction>;
	activity: Map<string, StoredActivity>;
	settings: Map<string, AgentSettings>;
} {
	const actions = new Map<string, StoredAction>();
	const activity = new Map<string, StoredActivity>();
	const settings = new Map<string, AgentSettings>();
	let sequence = 0;
	let clock = Date.parse("2026-12-10T00:00:00.000Z");
	const nextId = () => (++sequence).toString(16).padStart(24, "0");

	const ownAction = (userId: string, actionId: string) => {
		const action = actions.get(actionId);
		return action && action.userId === userId ? action : null;
	};
	const ownActivity = (userId: string, activityId: string) => {
		const row = activity.get(activityId);
		return row && row.userId === userId ? row : null;
	};
	const setResult = (
		userId: string,
		actionId: string,
		status: StoredAction["status"],
		result: ActionResult | null
	) => {
		const action = ownAction(userId, actionId);
		if (action) {
			actions.set(actionId, { ...action, status, result });
		}
	};

	return {
		actions,
		activity,
		settings,
		async claimAction(userId, actionId, status, now) {
			const action = ownAction(userId, actionId);
			if (
				!action ||
				action.status !== "pending" ||
				action.expiresAt.getTime() <= now.getTime()
			) {
				return null;
			}
			actions.set(actionId, { ...action, status });
			return action;
		},
		async claimUndo(userId, activityId, now) {
			const row = ownActivity(userId, activityId);
			if (!row || row.undo === null || row.undoneAt !== null) {
				return null;
			}
			activity.set(activityId, { ...row, undoneAt: now });
			return row;
		},
		async createAction(action: NewAction) {
			const stored: StoredAction = {
				...action,
				id: nextId(),
				result: null,
				status: "pending",
			};
			actions.set(stored.id, stored);
			return stored;
		},
		async expireAction(userId, actionId, now) {
			const action = ownAction(userId, actionId);
			if (
				action?.status === "pending" &&
				action.expiresAt.getTime() <= now.getTime()
			) {
				actions.set(actionId, { ...action, status: "expired" });
			}
		},
		async failAction(userId, actionId, result) {
			setResult(userId, actionId, "failed", result);
		},
		async findAction(userId, actionId) {
			return ownAction(userId, actionId);
		},
		async findActions(userId, actionIds) {
			return actionIds.flatMap((id) => {
				const action = ownAction(userId, id);
				return action ? [action] : [];
			});
		},
		async findActivity(userId, activityId) {
			return ownActivity(userId, activityId);
		},
		async getSettings(userId) {
			return settings.get(userId) ?? { askBeforeWrites: true };
		},
		async listActivity(userId, before, limit) {
			return [...activity.values()]
				.filter(
					(row) => row.userId === userId && (!before || row.id < before.id)
				)
				.sort((a, b) => (a.id < b.id ? 1 : -1))
				.slice(0, limit);
		},
		async recordActivity(row: NewActivity) {
			clock += 1000;
			const stored: StoredActivity = {
				...row,
				id: nextId(),
				createdAt: new Date(clock),
				undoneAt: null,
			};
			activity.set(stored.id, stored);
			return stored;
		},
		async releaseAction(userId, actionId) {
			const action = ownAction(userId, actionId);
			if (action?.status === "done" && action.result === null) {
				actions.set(actionId, { ...action, status: "pending" });
			}
		},
		async releaseUndo(userId, activityId) {
			const row = ownActivity(userId, activityId);
			if (row) {
				activity.set(activityId, { ...row, undoneAt: null });
			}
		},
		async setSettings(userId, next) {
			settings.set(userId, next);
			return next;
		},
		async settleAction(userId, actionId, result) {
			setResult(userId, actionId, "done", result);
		},
	};
}
