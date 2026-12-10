import type {
	AgentActionKind,
	AgentActionState,
	AgentChange,
	AgentSettings,
	AgentWriteToolName,
} from "@updatenight/types/agent";
import { connectedDb } from "../connected-db.ts";
import type { AgentEntity } from "./agent-tools.ts";

/**
 * Where the agent keeps its pending actions, its activity log and the
 * member's setting. Every method takes the owner's user id and every query
 * filters on it, so one member can never read, decide or undo another's
 * rows. The two claims are single conditional writes, which is what makes an
 * approval and an undo single use under any number of parallel requests.
 */

export interface ActionResult {
	activityId?: string;
	summary: string;
	undoable: boolean;
}

export interface StoredAction {
	args: unknown;
	changes: AgentChange[];
	expiresAt: Date;
	id: string;
	kind: AgentActionKind;
	result: ActionResult | null;
	status: AgentActionState;
	title: string;
	tool: AgentWriteToolName;
	undo: boolean;
	userId: string;
}

export type NewAction = Omit<StoredAction, "id" | "result" | "status">;

export interface StoredActivity {
	actionId: string;
	createdAt: Date;
	entity: AgentEntity;
	id: string;
	kind: AgentActionKind;
	sentence: string;
	tool: AgentWriteToolName;
	undo: unknown;
	undoneAt: Date | null;
	userId: string;
}

export type NewActivity = Omit<StoredActivity, "createdAt" | "id" | "undoneAt">;

export interface AgentStore {
	/**
	 * Takes a pending, unexpired action of the owner and sets it to `status`
	 * in one write. Returns the action as it was, or null when no such
	 * action could be claimed.
	 */
	claimAction(
		userId: string,
		actionId: string,
		status: "cancelled" | "done",
		now: Date
	): Promise<StoredAction | null>;
	/** Takes an undoable, not yet undone activity row of the owner. */
	claimUndo(
		userId: string,
		activityId: string,
		now: Date
	): Promise<StoredActivity | null>;
	createAction(action: NewAction): Promise<StoredAction>;
	/** Marks a pending action of the owner whose time ran out as expired. */
	expireAction(userId: string, actionId: string, now: Date): Promise<void>;
	/** Marks a claimed action whose change failed. */
	failAction(
		userId: string,
		actionId: string,
		result: ActionResult
	): Promise<void>;
	findAction(userId: string, actionId: string): Promise<StoredAction | null>;
	findActions(userId: string, actionIds: string[]): Promise<StoredAction[]>;
	findActivity(
		userId: string,
		activityId: string
	): Promise<StoredActivity | null>;
	getSettings(userId: string): Promise<AgentSettings>;
	/** The owner's rows, newest first, after the `before` row when given. */
	listActivity(
		userId: string,
		before: StoredActivity | null,
		limit: number
	): Promise<StoredActivity[]>;
	recordActivity(activity: NewActivity): Promise<StoredActivity>;
	/** Puts a claimed action back to pending, for a change that may retry. */
	releaseAction(userId: string, actionId: string): Promise<void>;
	/** Gives back an undo claim whose change could not be reversed. */
	releaseUndo(userId: string, activityId: string): Promise<void>;
	setSettings(userId: string, settings: AgentSettings): Promise<AgentSettings>;
	/** Stores the outcome of an applied action. */
	settleAction(
		userId: string,
		actionId: string,
		result: ActionResult
	): Promise<void>;
}

interface ActionDocument {
	_id: unknown;
	args: unknown;
	changes?: AgentChange[];
	expiresAt: Date;
	kind: AgentActionKind;
	result?: ActionResult | null;
	status: AgentActionState;
	title: string;
	tool: AgentWriteToolName;
	undo: boolean;
	userId: string;
}

interface ActivityDocument {
	_id: unknown;
	actionId: string;
	createdAt: Date;
	entity: AgentEntity;
	kind: AgentActionKind;
	sentence: string;
	tool: AgentWriteToolName;
	undo?: unknown;
	undoneAt?: Date | null;
	userId: string;
}

const OBJECT_ID = /^[a-f0-9]{24}$/;

function storedAction(document: ActionDocument): StoredAction {
	return {
		id: String(document._id),
		userId: document.userId,
		kind: document.kind,
		tool: document.tool,
		args: document.args,
		title: document.title,
		changes: (document.changes ?? []).map((change) => ({
			label: change.label,
			after: change.after,
			...(typeof change.before === "string" ? { before: change.before } : {}),
		})),
		undo: document.undo,
		status: document.status,
		expiresAt: document.expiresAt,
		result: document.result
			? {
					summary: document.result.summary,
					undoable: Boolean(document.result.undoable),
					...(document.result.activityId
						? { activityId: document.result.activityId }
						: {}),
				}
			: null,
	};
}

function storedActivity(document: ActivityDocument): StoredActivity {
	return {
		id: String(document._id),
		userId: document.userId,
		kind: document.kind,
		tool: document.tool,
		actionId: document.actionId,
		sentence: document.sentence,
		entity: { kind: document.entity.kind, id: document.entity.id },
		undo: document.undo ?? null,
		undoneAt: document.undoneAt ?? null,
		createdAt: document.createdAt,
	};
}

/** The store on MongoDB, through the models of @updatenight/db. */
export function mongoAgentStore(): AgentStore {
	return {
		async createAction(action) {
			const { AgentPendingAction } = await connectedDb();
			const created = await AgentPendingAction.create({
				...action,
				status: "pending",
			});
			return storedAction(created.toObject() as ActionDocument);
		},
		async claimAction(userId, actionId, status, now) {
			if (!OBJECT_ID.test(actionId)) {
				return null;
			}
			const { AgentPendingAction } = await connectedDb();
			const claimed = await AgentPendingAction.findOneAndUpdate(
				{ _id: actionId, userId, status: "pending", expiresAt: { $gt: now } },
				{ $set: { status, decidedAt: now } },
				{ new: false }
			).lean<ActionDocument | null>();
			return claimed ? storedAction(claimed) : null;
		},
		async findAction(userId, actionId) {
			if (!OBJECT_ID.test(actionId)) {
				return null;
			}
			const { AgentPendingAction } = await connectedDb();
			const found = await AgentPendingAction.findOne({
				_id: actionId,
				userId,
			}).lean<ActionDocument | null>();
			return found ? storedAction(found) : null;
		},
		async findActions(userId, actionIds) {
			const ids = actionIds.filter((id) => OBJECT_ID.test(id));
			if (!ids.length) {
				return [];
			}
			const { AgentPendingAction } = await connectedDb();
			const found = await AgentPendingAction.find({
				_id: { $in: ids },
				userId,
			}).lean<ActionDocument[]>();
			return found.map(storedAction);
		},
		async expireAction(userId, actionId, now) {
			const { AgentPendingAction } = await connectedDb();
			await AgentPendingAction.updateOne(
				{ _id: actionId, userId, status: "pending", expiresAt: { $lte: now } },
				{ $set: { status: "expired" } }
			);
		},
		async releaseAction(userId, actionId) {
			const { AgentPendingAction } = await connectedDb();
			await AgentPendingAction.updateOne(
				{ _id: actionId, userId, status: "done", result: null },
				{ $set: { status: "pending" }, $unset: { decidedAt: "" } }
			);
		},
		async failAction(userId, actionId, result) {
			const { AgentPendingAction } = await connectedDb();
			await AgentPendingAction.updateOne(
				{ _id: actionId, userId, status: "done" },
				{ $set: { status: "failed", result } }
			);
		},
		async settleAction(userId, actionId, result) {
			const { AgentPendingAction } = await connectedDb();
			await AgentPendingAction.updateOne(
				{ _id: actionId, userId, status: "done" },
				{ $set: { result } }
			);
		},
		async recordActivity(activity) {
			const { AgentActivity } = await connectedDb();
			const created = await AgentActivity.create({
				...activity,
				undoneAt: null,
			});
			return storedActivity(created.toObject() as ActivityDocument);
		},
		async listActivity(userId, before, limit) {
			const { AgentActivity } = await connectedDb();
			const filter = before
				? {
						userId,
						$or: [
							{ createdAt: { $lt: before.createdAt } },
							{ createdAt: before.createdAt, _id: { $lt: before.id } },
						],
					}
				: { userId };
			const rows = await AgentActivity.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.limit(limit)
				.lean<ActivityDocument[]>();
			return rows.map(storedActivity);
		},
		async findActivity(userId, activityId) {
			if (!OBJECT_ID.test(activityId)) {
				return null;
			}
			const { AgentActivity } = await connectedDb();
			const found = await AgentActivity.findOne({
				_id: activityId,
				userId,
			}).lean<ActivityDocument | null>();
			return found ? storedActivity(found) : null;
		},
		async claimUndo(userId, activityId, now) {
			if (!OBJECT_ID.test(activityId)) {
				return null;
			}
			const { AgentActivity } = await connectedDb();
			const claimed = await AgentActivity.findOneAndUpdate(
				{ _id: activityId, userId, undoneAt: null, undo: { $ne: null } },
				{ $set: { undoneAt: now } },
				{ new: false }
			).lean<ActivityDocument | null>();
			return claimed ? storedActivity(claimed) : null;
		},
		async releaseUndo(userId, activityId) {
			const { AgentActivity } = await connectedDb();
			await AgentActivity.updateOne(
				{ _id: activityId, userId },
				{ $set: { undoneAt: null } }
			);
		},
		async getSettings(userId) {
			const { AgentSettings: Settings } = await connectedDb();
			const found = await Settings.findOne({ userId }).lean<{
				askBeforeWrites?: boolean;
			} | null>();
			return { askBeforeWrites: found?.askBeforeWrites !== false };
		},
		async setSettings(userId, settings) {
			const { AgentSettings: Settings } = await connectedDb();
			const saved = await Settings.findOneAndUpdate(
				{ userId },
				{ $set: { askBeforeWrites: settings.askBeforeWrites } },
				{ new: true, upsert: true }
			).lean<{ askBeforeWrites?: boolean } | null>();
			return { askBeforeWrites: saved?.askBeforeWrites !== false };
		},
	};
}
