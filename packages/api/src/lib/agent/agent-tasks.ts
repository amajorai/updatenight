import type {
	AgentTaskState,
	AgentTaskStep,
	AgentTaskView,
} from "@updatenight/types/agent";
import { z } from "zod";

/**
 * The subagent tasks of each member (the AgentTask collection). A task is
 * keyed by the id of the main thread's tool call that started it, and every
 * read and write carries the member's id: a task id that is not theirs reads
 * as missing.
 */

export const MAX_TASK_STEPS = 12;
export const MAX_TASK_TITLE = 80;
export const MAX_TASK_RESULT = 8000;
/** The longest a task may run; one still "running" after this has stopped. */
export const TASK_STALE_MS = 3 * 60 * 1000;
/** What the main thread reads of a task's result in a later turn. */
const RECORD_RESULT_MAX = 1500;

export const taskIdSchema = z
	.string()
	.min(1)
	.max(200)
	.regex(/^[\w:.-]+$/);

export const runTaskInput = z.strictObject({
	title: z
		.string()
		.min(3)
		.max(MAX_TASK_TITLE)
		.describe("A short title the member sees on the task card."),
	instructions: z
		.string()
		.min(10)
		.max(2000)
		.describe(
			"What the subagent should find out, with every detail it needs. It cannot see this conversation."
		),
});

export const TASK_STOPPED = "The task stopped before it finished.";

export interface TaskRow {
	createdAt: Date;
	error?: string | null;
	finishedAt?: Date | null;
	result?: string;
	state: AgentTaskState;
	steps?: AgentTaskStep[];
	taskId: string;
	title: string;
	updatedAt: Date;
}

/** A task as its card shows it. A running task past its time has stopped. */
export function taskView(row: TaskRow, now = Date.now()): AgentTaskView {
	const stale =
		row.state === "running" &&
		now - new Date(row.updatedAt).getTime() > TASK_STALE_MS;
	return {
		error: stale ? TASK_STOPPED : (row.error ?? null),
		finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : null,
		result: row.result ?? "",
		startedAt: new Date(row.createdAt).toISOString(),
		state: stale ? "failed" : row.state,
		steps: (row.steps ?? []).map((step) => ({
			failed: Boolean(step.failed),
			label: step.label,
			tool: step.tool,
			...(typeof step.count === "number" ? { count: step.count } : {}),
		})),
		taskId: row.taskId,
		title: row.title,
	};
}

/** What the main thread reads of a task in a later turn. */
export interface TaskRecord {
	result: string;
	state: AgentTaskState;
	taskId: string;
	title: string;
}

export function taskRecord(view: AgentTaskView): TaskRecord {
	return {
		result:
			view.state === "failed"
				? (view.error ?? TASK_STOPPED)
				: view.result.slice(0, RECORD_RESULT_MAX),
		state: view.state,
		taskId: view.taskId,
		title: view.title,
	};
}

async function collection() {
	const [{ connectMongo }, { AgentTask }] = await Promise.all([
		import("@updatenight/db"),
		import("@updatenight/db/models/agent-task.model"),
	]);
	await connectMongo();
	return AgentTask;
}

/** Records a new running task. False when the id is already taken. */
export async function startTask(
	userId: string,
	task: { chatId: string; taskId: string; title: string }
): Promise<boolean> {
	const AgentTask = await collection();
	const result = await AgentTask.updateOne(
		{ userId, taskId: task.taskId },
		{
			$setOnInsert: {
				userId,
				taskId: task.taskId,
				chatId: task.chatId,
				title: task.title.slice(0, MAX_TASK_TITLE),
				state: "running",
				steps: [],
				result: "",
			},
		},
		{ upsert: true }
	);
	return result.upsertedCount === 1;
}

export async function addTaskStep(
	userId: string,
	taskId: string,
	step: AgentTaskStep
): Promise<void> {
	const AgentTask = await collection();
	await AgentTask.updateOne(
		{ userId, taskId, state: "running" },
		{ $push: { steps: { $each: [step], $slice: -MAX_TASK_STEPS } } }
	);
}

export async function finishTask(
	userId: string,
	taskId: string,
	outcome: { error: string } | { result: string }
): Promise<void> {
	const AgentTask = await collection();
	await AgentTask.updateOne(
		{ userId, taskId, state: "running" },
		{
			$set:
				"error" in outcome
					? { state: "failed", error: outcome.error, finishedAt: new Date() }
					: {
							state: "done",
							result: outcome.result.slice(0, MAX_TASK_RESULT),
							finishedAt: new Date(),
						},
		}
	);
}

const TASK_FIELDS = {
	_id: 0,
	createdAt: 1,
	error: 1,
	finishedAt: 1,
	result: 1,
	state: 1,
	steps: 1,
	taskId: 1,
	title: 1,
	updatedAt: 1,
} as const;

/** One of the member's tasks, or null. */
export async function getTask(
	userId: string,
	taskId: string
): Promise<AgentTaskView | null> {
	const AgentTask = await collection();
	const row = (await AgentTask.findOne(
		{ userId, taskId },
		TASK_FIELDS
	).lean()) as TaskRow | null;
	return row ? taskView(row) : null;
}

/** The records of the member's tasks among `taskIds`, for the model. */
export async function describeTasks(
	userId: string,
	taskIds: string[]
): Promise<TaskRecord[]> {
	if (taskIds.length === 0) {
		return [];
	}
	const AgentTask = await collection();
	const rows = (await AgentTask.find(
		{ userId, taskId: { $in: taskIds.slice(0, 20) } },
		TASK_FIELDS
	).lean()) as TaskRow[];
	return rows.map((row) => taskRecord(taskView(row)));
}
