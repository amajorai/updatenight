// Progress posts: the short "shipped X today" posts `un progress` drafts from
// a member's recent git commits and token use. A draft never posts by
// itself. Its owner reads it in a terminal and posts it, edits it or throws
// it away. The checks below run the same way in the CLI and the API. Pure
// and safe in a browser.

/** Longest draft, in characters. Progress posts stay short. */
export const PROGRESS_DRAFT_MAX_LENGTH = 500;
/** Fewest words a draft needs, links not counted. */
export const PROGRESS_DRAFT_MIN_WORDS = 3;
/** Most emoji a draft may have. */
export const PROGRESS_DRAFT_MAX_EMOJI = 1;
/** Most hashtags a draft may have. */
export const PROGRESS_DRAFT_MAX_HASHTAGS = 2;
/** Most drafts that may wait for review at once. */
export const PROGRESS_DRAFT_MAX_PENDING = 20;
/** Longest project name kept on a draft. */
export const PROGRESS_DRAFT_PROJECT_MAX = 80;

/** Where a draft was written. */
export const PROGRESS_DRAFT_SOURCES = ["cli"] as const;
export type ProgressDraftSource = (typeof PROGRESS_DRAFT_SOURCES)[number];

export const PROGRESS_DRAFT_STATES = [
	"pending",
	"posted",
	"discarded",
] as const;
export type ProgressDraftState = (typeof PROGRESS_DRAFT_STATES)[number];

/** A draft waiting for its owner, as the API answers it. */
export interface ProgressDraft {
	readonly body: string;
	/** ISO time. */
	readonly createdAt: string;
	readonly id: string;
	/** The project the agent named, or null. Shown to the owner only. */
	readonly project: string | null;
	readonly source: ProgressDraftSource;
}

/** GET /api/progress-drafts */
export interface ProgressDraftList {
	readonly items: readonly ProgressDraft[];
}

/** The command that posts or discards saved drafts. */
export const PROGRESS_REVIEW_COMMAND = "un progress review";

export type ProgressDraftProblemCode =
	| "emoji"
	| "empty"
	| "hashtags"
	| "hype"
	| "shouting"
	| "too-long"
	| "too-short"
	| "vague";

/** One reason a draft cannot be saved or posted as it reads. */
export interface ProgressDraftProblem {
	readonly code: ProgressDraftProblemCode;
	readonly message: string;
}

// Hype and filler words. Matched as whole words, any case.
const HYPE_WORDS = [
	"revolutionary",
	"revolutioni[sz](?:e|es|ed|ing)",
	"game[- ]?chang(?:er|ers|ing)",
	"groundbreaking",
	"cutting[- ]edge",
	"next[- ]level",
	"world[- ]class",
	"best[- ]in[- ]class",
	"state[- ]of[- ]the[- ]art",
	"seamless(?:ly)?",
	"supercharg(?:e|ed|es|ing)",
	"unleash(?:ed|es|ing)?",
	"blazing(?:ly)?[- ]fast",
	"lightning[- ]fast",
	"insane(?:ly)?",
	"mind[- ]?blowing",
	"10x",
	"disrupt(?:ive|ing|s)?",
	"synergy",
	"paradigm[- ]shift",
	"thrilled",
	"excited to (?:announce|share)",
	"incredible",
	"incredibly",
	"amazing",
	"awesome",
	"magical",
	"massive",
	"crushing it",
	"beast mode",
	"to the moon",
	"rockstar",
	"ninja",
	"skyrocket(?:ed|ing|s)?",
	"empower(?:s|ed|ing)?",
	"elevate[sd]?",
];

// Lines that say nothing concrete happened.
const VAGUE_PHRASES = [
	"made (?:some |good |great |a lot of |lots of )?progress",
	"worked on (?:stuff|things|some things|a few things)",
	"(?:various|misc|miscellaneous|minor|some|general) (?:fixes|improvements|updates|changes|tweaks)",
	"bug fixes and improvements",
	"productive day",
	"lots of (?:work|progress)",
	"stay tuned",
	"more to come",
	"coming soon",
	"big things",
];

const WORD_EDGE_BEFORE = "(?<![\\p{L}\\p{N}])";
const WORD_EDGE_AFTER = "(?![\\p{L}\\p{N}])";
const HYPE_PATTERN = new RegExp(
	`${WORD_EDGE_BEFORE}(?:${HYPE_WORDS.join("|")})${WORD_EDGE_AFTER}`,
	"giu"
);
const VAGUE_PATTERN = new RegExp(
	`${WORD_EDGE_BEFORE}(?:${VAGUE_PHRASES.join("|")})${WORD_EDGE_AFTER}`,
	"giu"
);
const URL_PATTERN = /https?:\/\/\S+/giu;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/gu;
// "#123" is an issue number, not a hashtag.
const HASHTAG_PATTERN = /(?:^|\s)#[\p{L}_][\p{L}\p{N}_]*/gu;
const CAPS_WORD = /^\p{Lu}{4,}$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const SPACES = /\s+/;
// Names such as JSON, HTTPS or README are fine; a run of them is shouting.
const MAX_CAPS_WORDS = 2;
const MAX_CAPS_SHARE = 0.3;
const MAX_EXCLAMATIONS = 1;

/**
 * The text a draft is stored with: trimmed, line ends made "\n", runs of
 * spaces and tabs made one space, at most one empty line in a row, and no
 * control characters.
 */
export function normalizeProgressDraft(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.replace(/(?!\n)\p{Cc}/gu, " ")
		.replace(/[^\S\n]+/g, " ")
		.replace(/ ?\n ?/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function countMatches(text: string, pattern: RegExp): number {
	return text.match(pattern)?.length ?? 0;
}

function distinctMatches(text: string, pattern: RegExp): string[] {
	return [
		...new Set((text.match(pattern) ?? []).map((word) => word.toLowerCase())),
	];
}

function quoted(words: readonly string[]): string {
	return words.map((word) => `"${word}"`).join(", ");
}

/** The words of a draft, links left out. */
function wordsOf(text: string): string[] {
	return text
		.replace(URL_PATTERN, " ")
		.split(SPACES)
		.filter((word) => HAS_LETTER_OR_DIGIT.test(word));
}

function shoutingProblem(text: string): ProgressDraftProblem | null {
	const words = wordsOf(text);
	const capsWords = words.filter((word) =>
		CAPS_WORD.test(word.replace(/[^\p{L}]/gu, ""))
	);
	if (countMatches(text, /!/g) > MAX_EXCLAMATIONS) {
		return { code: "shouting", message: "Use one exclamation mark at most." };
	}
	if (
		capsWords.length > MAX_CAPS_WORDS &&
		capsWords.length >= words.length * MAX_CAPS_SHARE
	) {
		return { code: "shouting", message: "Write it without words in all caps." };
	}
	return null;
}

/**
 * The reasons a draft cannot be saved or posted as it reads, or an empty
 * list when it is fine: short, concrete, no hype words, no emoji spam, not
 * empty. Checks the normalized text.
 */
export function checkProgressDraft(text: string): ProgressDraftProblem[] {
	const body = normalizeProgressDraft(text);
	if (body.length === 0) {
		return [
			{
				code: "empty",
				message:
					"The draft is empty. Write one or two lines about what you shipped.",
			},
		];
	}
	const problems: ProgressDraftProblem[] = [];
	if (body.length > PROGRESS_DRAFT_MAX_LENGTH) {
		problems.push({
			code: "too-long",
			message: `Too long: ${body.length} characters. Keep it to ${PROGRESS_DRAFT_MAX_LENGTH}.`,
		});
	}
	if (wordsOf(body).length < PROGRESS_DRAFT_MIN_WORDS) {
		problems.push({
			code: "too-short",
			message: `Too short. Say what you shipped in at least ${PROGRESS_DRAFT_MIN_WORDS} words.`,
		});
	}
	const hype = distinctMatches(body, HYPE_PATTERN);
	if (hype.length > 0) {
		problems.push({
			code: "hype",
			message: `Drop the hype: ${quoted(hype)}. Say what changed instead.`,
		});
	}
	const vague = distinctMatches(body, VAGUE_PATTERN);
	if (vague.length > 0) {
		problems.push({
			code: "vague",
			message: `Too vague: ${quoted(vague)}. Name the thing you shipped or fixed.`,
		});
	}
	if (countMatches(body, EMOJI_PATTERN) > PROGRESS_DRAFT_MAX_EMOJI) {
		problems.push({
			code: "emoji",
			message: `Use ${PROGRESS_DRAFT_MAX_EMOJI} emoji at most.`,
		});
	}
	if (countMatches(body, HASHTAG_PATTERN) > PROGRESS_DRAFT_MAX_HASHTAGS) {
		problems.push({
			code: "hashtags",
			message: `Use ${PROGRESS_DRAFT_MAX_HASHTAGS} hashtags at most.`,
		});
	}
	const shouting = shoutingProblem(body);
	if (shouting) {
		problems.push(shouting);
	}
	return problems;
}

/** A project name as a draft keeps it: one line, trimmed, short. */
export function normalizeDraftProject(value: string | null | undefined) {
	const project = normalizeProgressDraft(value ?? "")
		.replace(/\n/g, " ")
		.slice(0, PROGRESS_DRAFT_PROJECT_MAX)
		.trim();
	return project.length > 0 ? project : null;
}
