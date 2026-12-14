import {
	checkProgressDraft,
	PROGRESS_DRAFT_MAX_LENGTH,
} from "@updatenight/types/progress";
import { formatTokens } from "../usage/report.ts";
import type { GitCommit } from "./git.ts";

/** Token use that goes with a draft: totals only. */
export interface ProgressUsage {
	readonly tokens: number;
	/** Display names, most tokens first, e.g. ["Claude Code", "Codex"]. */
	readonly tools: readonly string[];
}

export interface ProgressDraftInput {
	readonly commits: readonly GitCommit[];
	readonly days: number;
	readonly project: string;
	readonly usage: ProgressUsage | null;
}

// Commit kinds, most worth telling first. Anything unnamed sits in between.
const KIND_RANK: Readonly<Record<string, number>> = {
	feat: 0,
	fix: 1,
	perf: 1,
	refactor: 3,
	docs: 3,
	build: 4,
	chore: 4,
	ci: 4,
	style: 4,
	test: 4,
};
const PLAIN_RANK = 2;
const SUBJECT_MAX = 120;
// Problems that make a commit subject unfit for a public post.
const UNFIT = new Set(["emoji", "hashtags", "hype", "shouting", "vague"]);

const CONVENTIONAL_PREFIX = /^([a-z]+)(?:\([^)]*\))?!?:\s*/i;
const SKIPPED_SUBJECT =
	/^(?:merge (?:branch|pull request|remote-tracking)|wip\b|fixup!|squash!|amend!)/i;
const ISSUE_REFERENCE = /\s*\(?#\d+\)?/g;
const EMOJI_SHORTCODE = /:[a-z0-9_+-]+:/gi;
const EMOJI = /\p{Extended_Pictographic}️?/gu;
const CONTROL = /\p{Cc}/gu;
const TRAILING_PUNCTUATION = /[\s.,;:]+$/;

/** One commit subject as a bullet line, ranked, or null when it is not fit. */
export interface CleanSubject {
	readonly rank: number;
	readonly text: string;
}

const shorten = (text: string): string => {
	if (text.length <= SUBJECT_MAX) {
		return text;
	}
	const cut = text.slice(0, SUBJECT_MAX - 1);
	const space = cut.lastIndexOf(" ");
	return `${(space > SUBJECT_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/**
 * A commit subject as it reads in a post: no "feat(web):" prefix, issue
 * numbers or emoji, first letter in capitals. Null for merges, work in
 * progress and subjects the post rules would refuse.
 */
export const cleanSubject = (subject: string): CleanSubject | null => {
	const raw = subject.replace(CONTROL, " ").trim();
	if (SKIPPED_SUBJECT.test(raw)) {
		return null;
	}
	const kind = CONVENTIONAL_PREFIX.exec(raw)?.[1]?.toLowerCase();
	const text = raw
		.replace(CONVENTIONAL_PREFIX, "")
		.replace(ISSUE_REFERENCE, "")
		.replace(EMOJI_SHORTCODE, "")
		.replace(EMOJI, "")
		.replace(/\s+/g, " ")
		.replace(TRAILING_PUNCTUATION, "")
		.trim();
	if (!/[\p{L}\p{N}]/u.test(text)) {
		return null;
	}
	const line = shorten(`${text.charAt(0).toUpperCase()}${text.slice(1)}`);
	if (checkProgressDraft(line).some((problem) => UNFIT.has(problem.code))) {
		return null;
	}
	const rank =
		kind !== undefined && Object.hasOwn(KIND_RANK, kind)
			? (KIND_RANK[kind] ?? PLAIN_RANK)
			: PLAIN_RANK;
	return { rank, text: line };
};

/** "A", "A and B", "A, B and C". */
export const joinNames = (names: readonly string[]): string =>
	names.length <= 1
		? (names[0] ?? "")
		: `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const plural = (count: number, word: string): string =>
	`${count} ${word}${count === 1 ? "" : "s"}`;

/** "today" or "in the last 3 days". */
export const periodLabel = (days: number): string =>
	days === 1 ? "today" : `in the last ${days} days`;

const footerOf = (input: ProgressDraftInput): string => {
	const commits = plural(input.commits.length, "commit");
	if (!input.usage || input.usage.tokens <= 0) {
		return `${commits}.`;
	}
	const tools =
		input.usage.tools.length > 0 ? ` with ${joinNames(input.usage.tools)}` : "";
	return `${commits}, ${formatTokens(input.usage.tokens)} tokens${tools}.`;
};

/**
 * A progress post from the member's commits and token use: a line that
 * names the project, the commits worth telling as bullets (features first),
 * and one line of totals. Never longer than PROGRESS_DRAFT_MAX_LENGTH;
 * bullets that do not fit are counted instead.
 */
export const composeProgressDraft = (input: ProgressDraftInput): string => {
	const seen = new Set<string>();
	const bullets: CleanSubject[] = [];
	for (const commit of input.commits) {
		const clean = cleanSubject(commit.subject);
		const key = clean?.text.toLowerCase();
		if (clean && key && !seen.has(key)) {
			seen.add(key);
			bullets.push(clean);
		}
	}
	// A stable sort keeps commits of one rank newest first.
	bullets.sort((a, b) => a.rank - b.rank);

	const header = `Shipped in ${input.project} ${periodLabel(input.days)}:`;
	const footer = footerOf(input);
	const lines: string[] = [];
	const lengthWith = (extra: readonly string[]) =>
		[header, ...lines, ...extra, footer].join("\n").length;
	for (const [index, bullet] of bullets.entries()) {
		const left = bullets.length - index - 1;
		const more = left > 0 ? [`- ${plural(left, "more change")}`] : [];
		if (lengthWith([`- ${bullet.text}`, ...more]) > PROGRESS_DRAFT_MAX_LENGTH) {
			lines.push(`- ${plural(bullets.length - index, "more change")}`);
			break;
		}
		lines.push(`- ${bullet.text}`);
	}
	return [header, ...lines, footer].join("\n");
};
