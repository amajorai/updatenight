import {
	AGENT_READ_TOOL_NAMES,
	AGENT_TASK_STATES,
	AGENT_TASK_TOOL_NAME,
	type AgentTaskState,
	type AgentTaskStep,
	type AgentTaskView,
	agentStepCount,
	agentStepLabel,
} from "@updatenight/types/agent";

/**
 * What the chat shows of the agent's read steps and of the tasks it hands to
 * a subagent, read from the tool parts of a message. Parts come back from
 * saved history, so every field is checked.
 */

export const TASK_TOOL = `tool-${AGENT_TASK_TOOL_NAME}`;
const STEP_TOOLS = new Set<string>(
	AGENT_READ_TOOL_NAMES.map((name) => `tool-${name}`)
);
const LINKS_MAX = 8;

export function isStepPart(type: string): boolean {
	return STEP_TOOLS.has(type);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

export interface StepLink {
	detail: string;
	/** Off the site: opens in a new tab. */
	external: boolean;
	href: string;
	label: string;
}

/** A path on the site, or a public web address. */
function safeHref(value: unknown): { external: boolean; href: string } | null {
	const href = text(value);
	if (href.startsWith("/") && !href.startsWith("//")) {
		return { external: false, href };
	}
	try {
		const url = new URL(href);
		return url.protocol === "https:" || url.protocol === "http:"
			? { external: true, href: url.toString() }
			: null;
	} catch {
		return null;
	}
}

function link(
	href: unknown,
	label: string,
	detail: string
): StepLink | StepLink[] {
	const target = safeHref(href);
	return target && label ? { ...target, detail, label } : [];
}

function listOf(output: Record<string, unknown>, key: string): unknown[] {
	const value = output[key];
	return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** The pages a read step found, to open from the step. */
export function stepLinks(output: unknown): StepLink[] {
	if (!isRecord(output)) {
		return [];
	}
	const entries = [
		...listOf(output, "results"),
		...listOf(output, "saved"),
		...listOf(output, "entries"),
		...(isRecord(output.entry) ? [output.entry] : []),
	] as Record<string, unknown>[];
	const links: StepLink[] = [
		...entries.flatMap((entry) =>
			link(
				entry.path ?? entry.url,
				text(entry.name),
				text(entry.tagline) || text(entry.source)
			)
		),
		...(listOf(output, "news") as Record<string, unknown>[]).flatMap((item) =>
			link(item.path, text(item.title), text(item.source))
		),
		...(listOf(output, "posts") as Record<string, unknown>[]).flatMap((item) =>
			link(item.path, text(item.excerpt), text(item.author))
		),
	];
	if (typeof output.url === "string") {
		links.push(
			...[link(output.url, text(output.title) || output.url, "")].flat()
		);
	}
	return links.slice(0, LINKS_MAX);
}

export type StepStatus = "running" | "done" | "failed" | "stopped";

export interface StepView {
	count: number | null;
	error: string | null;
	label: string;
	links: StepLink[];
	status: StepStatus;
}

const BUSY = new Set(["streaming", "submitted"]);

/** A read tool part as one step row. */
export function stepView(
	part: Record<string, unknown> & { type: string },
	chatStatus?: string
): StepView {
	const tool = part.type.slice("tool-".length);
	const output = part.output;
	if (part.state === "output-available") {
		const error = isRecord(output) ? text(output.error) : "";
		return {
			count: agentStepCount(output),
			error: error || null,
			label: agentStepLabel(tool, part.input),
			links: stepLinks(output),
			status: error ? "failed" : "done",
		};
	}
	if (part.state === "output-error") {
		return {
			count: null,
			error: "This step failed.",
			label: agentStepLabel(tool, part.input),
			links: [],
			status: "failed",
		};
	}
	const running = chatStatus ? BUSY.has(chatStatus) : true;
	return {
		count: null,
		error: null,
		label: agentStepLabel(tool, part.input, running),
		links: [],
		status: running ? "running" : "stopped",
	};
}

/** "3 found", "Nothing found", or nothing when the step is not a list. */
export function countLine(count: number | null): string {
	if (count === null) {
		return "";
	}
	return count === 0 ? "Nothing found" : `${count} found`;
}

function parseStep(value: unknown): AgentTaskStep | null {
	if (!(isRecord(value) && typeof value.label === "string")) {
		return null;
	}
	return {
		failed: value.failed === true,
		label: value.label,
		tool: text(value.tool),
		...(typeof value.count === "number" ? { count: value.count } : {}),
	};
}

function isTaskState(value: unknown): value is AgentTaskState {
	return AGENT_TASK_STATES.includes(value as AgentTaskState);
}

export function parseTaskView(value: unknown): AgentTaskView | null {
	if (
		!(
			isRecord(value) &&
			typeof value.taskId === "string" &&
			typeof value.title === "string" &&
			isTaskState(value.state)
		)
	) {
		return null;
	}
	return {
		error: typeof value.error === "string" ? value.error : null,
		finishedAt: typeof value.finishedAt === "string" ? value.finishedAt : null,
		result: text(value.result),
		startedAt: text(value.startedAt),
		state: value.state,
		steps: Array.isArray(value.steps)
			? value.steps.flatMap((step) => parseStep(step) ?? [])
			: [],
		taskId: value.taskId,
		title: value.title,
	};
}

export interface TaskCardView {
	error: string | null;
	result: string;
	state: AgentTaskState;
	steps: AgentTaskStep[];
	title: string;
}

export const TASK_NOT_STARTED = "The task did not start.";

/**
 * What a task card shows: the saved task when there is one, else what the
 * chat's tool part says. `stored` is undefined while it loads and null when
 * the server has no such task.
 */
export function taskCardView(
	part: Record<string, unknown>,
	stored: AgentTaskView | null | undefined,
	gaveUp: boolean
): TaskCardView {
	const input = isRecord(part.input) ? part.input : {};
	const title = text(input.title) || "Task";
	if (stored) {
		return {
			error: stored.error,
			result: stored.result,
			state: stored.state,
			steps: stored.steps,
			title: stored.title || title,
		};
	}
	const output = isRecord(part.output) ? part.output : null;
	if (output && isTaskState(output.state)) {
		return {
			error: text(output.error) || null,
			result: text(output.result),
			state: output.state,
			steps: [],
			title,
		};
	}
	if (part.state === "output-error" || (stored === null && gaveUp)) {
		return {
			error: TASK_NOT_STARTED,
			result: "",
			state: "failed",
			steps: [],
			title,
		};
	}
	return { error: null, result: "", state: "running", steps: [], title };
}
