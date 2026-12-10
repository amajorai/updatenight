import {
	AGENT_ACTION_KINDS,
	AGENT_DECISION_STATUSES,
	AGENT_DECISIONS,
} from "@updatenight/types/agent";
import { z } from "zod";

/**
 * The zod side of the agent contract in @updatenight/types/agent. Every body,
 * query and chat part the agent routes read is parsed by one of these, and
 * each one is strict and bounded in size.
 */

/** How long a member has to answer an approve card. */
export const ACTION_TTL_MS = 15 * 60 * 1000;
/** Rows per page of the activity log. */
export const ACTIVITY_PAGE_SIZE = 20;
/** The most rows "What will change" may list. */
export const MAX_CHANGES = 6;
export const MAX_CHANGE_TEXT = 2000;
export const MAX_TITLE = 200;
export const MAX_SUMMARY = 300;

export const objectIdSchema = z
	.string()
	.regex(/^[a-fA-F0-9]{24}$/)
	.transform((value) => value.toLowerCase());

/** The body of `POST /api/agent/actions/:actionId`. */
export const decisionBodySchema = z.strictObject({
	decision: z.enum(AGENT_DECISIONS),
});

/** The body of `PATCH /api/agent/settings`. */
export const settingsPatchSchema = z.strictObject({
	askBeforeWrites: z.boolean(),
});

/** The query of `GET /api/agent/activity`. */
export const activityQuerySchema = z.strictObject({
	cursor: objectIdSchema.optional(),
});

export const agentChangeSchema = z.strictObject({
	label: z.string().min(1).max(80),
	before: z.string().max(MAX_CHANGE_TEXT).optional(),
	after: z.string().max(MAX_CHANGE_TEXT),
});

export const agentChangesSchema = z.array(agentChangeSchema).max(MAX_CHANGES);

/**
 * A `data-pending-action` part as the chat history may carry it back. The
 * server never acts on it: the action id is only used to look its own record
 * up, owner included.
 */
export const pendingActionDataSchema = z.strictObject({
	actionId: objectIdSchema,
	kind: z.enum(AGENT_ACTION_KINDS),
	title: z.string().max(MAX_TITLE),
	changes: agentChangesSchema,
	undo: z.boolean(),
	expiresAt: z.string().max(40),
});

/**
 * A `data-action-result` part of the member's follow-up turn. `status` and
 * `summary` are what the UI was told; the server ignores both and reads the
 * outcome from its own record of the action.
 */
export const actionResultDataSchema = z.strictObject({
	actionId: objectIdSchema,
	status: z.enum(AGENT_DECISION_STATUSES).optional(),
	summary: z.string().max(MAX_SUMMARY).optional(),
});

/** No action of this id belongs to the caller. Answered as 404. */
export class AgentNotFoundError extends Error {
	constructor() {
		super("Not found");
		this.name = "AgentNotFoundError";
	}
}

/**
 * The change could not be made or undone. `retry` is true when the member
 * may try the same thing again later (a write budget), and the route then
 * answers 429; otherwise 409.
 */
export class AgentConflictError extends Error {
	readonly retry: boolean;
	constructor(message: string, retry = false) {
		super(message);
		this.name = "AgentConflictError";
		this.retry = retry;
	}
}

/** The activity cursor is not a row of the caller. Answered as 400. */
export class AgentCursorError extends Error {
	constructor() {
		super("Invalid cursor");
		this.name = "AgentCursorError";
	}
}
