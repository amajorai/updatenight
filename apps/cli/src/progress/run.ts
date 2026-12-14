import {
	checkProgressDraft,
	normalizeProgressDraft,
	PROGRESS_REVIEW_COMMAND,
	type ProgressDraftProblem,
} from "@updatenight/types/progress";
import {
	USAGE_TOOL_NAMES,
	type UsageDayRow,
	type UsageTool,
	usageRowTokens,
} from "@updatenight/types/usage";
import { configStore } from "../config.ts";
import { terminalJson } from "../security.ts";
import { formatTokens } from "../usage/report.ts";
import { buildDayRows, windowStart } from "../usage/rows.ts";
import { scanUsage } from "../usage/scan.ts";
import {
	createProgressApi,
	DraftRejectedError,
	type ProgressApi,
} from "./api.ts";
import {
	composeProgressDraft,
	periodLabel,
	type ProgressUsage,
} from "./compose.ts";
import { type GitActivity, readGitActivity } from "./git.ts";
import { type ProgressIo, terminalIo } from "./terminal.ts";

export interface ProgressRunOptions {
	readonly days: number;
	readonly directory: string;
	readonly json: boolean;
	readonly project: string | null;
	readonly save: boolean;
	readonly usage: boolean;
}

/** Everything `un progress` reaches outside itself, so tests can stand in. */
export interface ProgressDeps {
	readonly api: (token: string) => ProgressApi;
	readonly io: ProgressIo;
	readonly now: Date;
	readonly readActivity: (cwd: string, sinceMs: number) => Promise<GitActivity>;
	readonly readUsage: (sinceMs: number) => Promise<UsageDayRow[]>;
	readonly token: string | null;
}

const RULE = "─".repeat(48);
const NOT_SIGNED_IN = "Not signed in. Run un login first.";
const POST_CHOICES = "Post it to Update Night? [y]es, [e]dit, [s]ave for later, [n]o: ";
const FIX_CHOICES = "Fix it first: [e]dit, [s]ave for later, [n]o: ";
const REVIEW_CHOICES = "[y] post, [e]dit, [d]iscard, [s]kip: ";
const REVIEW_FIX_CHOICES = "Fix it first: [e]dit, [d]iscard, [s]kip: ";

/** The member's tokens in one project, from rows of their local logs. */
export const projectUsage = (
	rows: readonly UsageDayRow[],
	project: string,
): ProgressUsage | null => {
	const byTool = new Map<UsageTool, number>();
	for (const row of rows) {
		if (row.project === project) {
			byTool.set(row.tool, (byTool.get(row.tool) ?? 0) + usageRowTokens(row));
		}
	}
	const tools = [...byTool.entries()]
		.filter(([, tokens]) => tokens > 0)
		.sort((a, b) => b[1] - a[1]);
	const tokens = tools.reduce((sum, [, count]) => sum + count, 0);
	return tokens > 0
		? { tokens, tools: tools.map(([tool]) => USAGE_TOOL_NAMES[tool]) }
		: null;
};

const showDraft = (
	io: ProgressIo,
	body: string,
	note: string | null,
): ProgressDraftProblem[] => {
	const problems = checkProgressDraft(body);
	io.write(["", "Draft (not posted)", RULE, body, RULE].join("\n"));
	if (note) {
		io.write(note);
	}
	if (problems.length > 0) {
		io.write(
			[
				"Fix before posting:",
				...problems.map((problem) => `  - ${problem.message}`),
			].join("\n"),
		);
	}
	return problems;
};

const choiceOf = (answer: string): string => answer.trim().toLowerCase().charAt(0);

const editDraft = async (io: ProgressIo, body: string): Promise<string> => {
	const edited = normalizeProgressDraft(await io.edit(body));
	return edited || body;
};

const savedMessage = `Saved as a draft. Nothing was posted. Run ${PROGRESS_REVIEW_COMMAND} in a terminal to post it.`;

/**
 * Shows a new draft and asks until the person posts it, saves it or stops.
 * Posting saves the draft and approves it in one go; the API checks it again.
 */
const confirmNewDraft = async (
	deps: ProgressDeps,
	api: ProgressApi,
	first: string,
	project: string | null,
	note: string,
): Promise<void> => {
	const { io } = deps;
	let body = first;
	for (;;) {
		const problems = showDraft(io, body, note);
		const choice = choiceOf(
			await io.ask(problems.length > 0 ? FIX_CHOICES : POST_CHOICES),
		);
		if (choice === "e") {
			body = await editDraft(io, body);
			continue;
		}
		if (choice === "y" && problems.length > 0) {
			continue;
		}
		if (choice === "y") {
			try {
				const draft = await api.create(body, project);
				try {
					const posted = await api.approve(draft.id);
					io.write(`Posted: ${posted.postUrl}`);
				} catch (error) {
					const message = error instanceof Error ? error.message : String(error);
					io.write(`${message}\n${savedMessage}`);
				}
				return;
			} catch (error) {
				if (error instanceof DraftRejectedError) {
					io.write(error.message);
					continue;
				}
				throw error;
			}
		}
		if (choice === "s") {
			if (problems.length > 0) {
				io.write("Edit the draft first: a saved draft must meet the post rules.");
				continue;
			}
			await api.create(body, project);
			io.write(savedMessage);
			return;
		}
		io.write("Not posted.");
		return;
	}
};

/** Runs `un progress`. It only ever posts after a person at a terminal says yes. */
export const runProgress = async (
	options: ProgressRunOptions,
	deps: ProgressDeps,
): Promise<void> => {
	const { io } = deps;
	const sinceMs = windowStart(options.days, deps.now);
	const activity = await deps.readActivity(options.directory, sinceMs);
	const period = periodLabel(options.days);
	if (activity.commits.length === 0) {
		io.write(
			`No commits by you in ${activity.repoName} ${period}. Try a longer window, for example --days 7.`,
		);
		return;
	}
	const usage = options.usage
		? projectUsage(await deps.readUsage(sinceMs), activity.repoName)
		: null;
	const project = options.project ?? activity.repoName;
	const body = composeProgressDraft({
		commits: activity.commits,
		days: options.days,
		project,
		usage,
	});
	const count = activity.commits.length;
	const note = `From ${count === 1 ? "1 commit" : `${count} commits`} in ${activity.repoName} ${period}${
		usage ? `, ${formatTokens(usage.tokens)} tokens in your local logs` : ""
	}. Nothing is sent until you say so.`;

	if (options.json) {
		io.write(
			terminalJson({
				body,
				commits: activity.commits.length,
				days: options.days,
				problems: checkProgressDraft(body),
				project,
				usage,
			}),
		);
		return;
	}
	if (options.save) {
		if (!deps.token) {
			throw new Error(NOT_SIGNED_IN);
		}
		const problems = showDraft(io, body, null);
		if (problems.length > 0) {
			throw new Error("Not saved: fix the draft first.");
		}
		await deps.api(deps.token).create(body, project);
		io.write(savedMessage);
		return;
	}
	if (!io.interactive) {
		showDraft(io, body, null);
		io.write(
			"Not posted. Run un progress in a terminal to read and post it, or add --save to keep it as a draft.",
		);
		return;
	}
	if (!deps.token) {
		showDraft(io, body, note);
		io.write(`${NOT_SIGNED_IN} Then run un progress again to post it.`);
		return;
	}
	await confirmNewDraft(deps, deps.api(deps.token), body, project, note);
};

/** Runs `un progress review`: each saved draft, posted only on a yes. */
export const runProgressReview = async (deps: ProgressDeps): Promise<void> => {
	const { io } = deps;
	if (!io.interactive) {
		throw new Error(
			`${PROGRESS_REVIEW_COMMAND} asks before it posts. Run it in a terminal.`,
		);
	}
	if (!deps.token) {
		throw new Error(NOT_SIGNED_IN);
	}
	const api = deps.api(deps.token);
	const drafts = await api.list();
	if (drafts.length === 0) {
		io.write("No saved drafts. Run un progress to write one.");
		return;
	}
	let posted = 0;
	for (const [index, draft] of drafts.entries()) {
		let body = draft.body;
		const note = `Draft ${index + 1} of ${drafts.length}${draft.project ? ` · ${draft.project}` : ""} · saved ${draft.createdAt.slice(0, 10)}`;
		for (;;) {
			const problems = showDraft(io, body, note);
			const choice = choiceOf(
				await io.ask(problems.length > 0 ? REVIEW_FIX_CHOICES : REVIEW_CHOICES),
			);
			if (choice === "e") {
				body = await editDraft(io, body);
				continue;
			}
			if (choice === "y" && problems.length > 0) {
				continue;
			}
			if (choice === "y") {
				try {
					const result = await api.approve(
						draft.id,
						body === draft.body ? undefined : body,
					);
					io.write(`Posted: ${result.postUrl}`);
					posted += 1;
				} catch (error) {
					if (error instanceof DraftRejectedError) {
						io.write(error.message);
						continue;
					}
					throw error;
				}
				break;
			}
			if (choice === "d") {
				await api.discard(draft.id);
				io.write("Discarded.");
				break;
			}
			io.write("Skipped. It stays saved.");
			break;
		}
	}
	io.write(`Done. Posted ${posted} of ${drafts.length}.`);
};

/** The real terminal, git, local logs and API. */
export const defaultProgressDeps = async (
	write: (line: string) => void,
): Promise<ProgressDeps> => {
	const config = await configStore.load();
	return {
		api: (token) => createProgressApi({ token }),
		io: terminalIo(write),
		now: new Date(),
		readActivity: (cwd, sinceMs) => readGitActivity({ cwd, sinceMs }),
		readUsage: async (sinceMs) => buildDayRows(await scanUsage(sinceMs)),
		token: config.token,
	};
};
