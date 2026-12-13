/**
 * The rules wording of an issue: every sentence built from the stored
 * fields of the picks, with no model. It is the whole issue for the
 * "rules" writer and the fallback of each sentence the model gets wrong,
 * so it has to read well on its own.
 */
import type {
	IssueContent,
	IssueNewsPick,
	IssueToolPick,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { ISSUE_SIZES } from "./config.ts";
import type {
	IssueCandidates,
	NewsCandidate,
	ToolCandidate,
} from "./select-score.ts";
import {
	cleanSentence,
	cutAtSentence,
	firstSentence,
	joinWords,
	KIND_ORDER,
	kindCount,
	plural,
	sentences,
	titleWords,
	wordOverlap,
} from "./select-text.ts";

/** Longest texts of an issue, in characters. The subject stays under 60. */
export const TEXT_MAX = {
	subject: 59,
	preheader: 110,
	intro: 420,
	blurb: 260,
} as const;

/** A tagline shorter than this gets the next sentence of the description. */
const SHORT_BLURB = 90;
/** A sentence that shares this much with the tagline says nothing new. */
const SAME_SENTENCE = 0.5;

export interface WordingInput {
	candidates: IssueCandidates;
	kind: NewsletterKind;
	news: NewsCandidate[];
	tools: ToolCandidate[];
}

/** What a tool does: its tagline, with one more sentence when it is short. */
export function toolBlurb(tool: ToolCandidate): string {
	const lead = cleanSentence(tool.tagline) || firstSentence(tool.description);
	if (lead.length >= SHORT_BLURB) {
		return cutAtSentence(lead, TEXT_MAX.blurb);
	}
	const leadWords = titleWords(lead);
	const more = sentences(tool.description).find(
		(sentence) => wordOverlap(titleWords(sentence), leadWords) < SAME_SENTENCE
	);
	const blurb = more ? `${lead} ${cleanSentence(more)}`.trim() : lead;
	return cutAtSentence(blurb, TEXT_MAX.blurb);
}

/** Why a story matters, else what happened. */
export function newsBlurb(story: NewsCandidate): string {
	const text = story.whyItMatters || firstSentence(story.summary);
	return cutAtSentence(cleanSentence(text), TEXT_MAX.blurb);
}

/**
 * Words after which a headline only adds detail: "Varlock joins Cloudflare
 * to bring schema validation" reads as "Varlock joins Cloudflare".
 */
// No colon: in "Lab report: robotics data doubles" the news comes after it.
const CLAUSE_BREAKS_RE =
	/\s*(?:;|,|\s-\s|\s(?:to|with|for|that|after|as|amid|while|which|by|in a|on a)\s)/gi;
const MIN_CORE_WORDS = 3;
/** How many top stories the subject may be named after. */
const SUBJECT_STORIES = 3;
const TRAILING_RE = /[\s,;:.-]+$/;

/** The first clause of a headline with enough words to stand alone. */
function firstClause(title: string): string {
	const clean = title.replace(TRAILING_RE, "");
	for (const match of clean.matchAll(CLAUSE_BREAKS_RE)) {
		const head = clean.slice(0, match.index).trim();
		if (head.split(" ").length >= MIN_CORE_WORDS) {
			return head;
		}
	}
	return clean;
}

/** The short form of a headline when it fits whole, else null. */
export function wholeHeadline(title: string, max: number): string | null {
	const core = firstClause(title);
	return core.length <= max ? core : null;
}

/** The short form of a headline, at most `max` characters, whole words. */
export function headlineCore(title: string, max: number): string {
	const core = firstClause(title);
	if (core.length <= max) {
		return core;
	}
	const cut = core.slice(0, max + 1);
	const lastSpace = cut.lastIndexOf(" ");
	return (lastSpace > 0 ? cut.slice(0, lastSpace) : core.slice(0, max)).replace(
		TRAILING_RE,
		""
	);
}

function sumCounts(byKind: Record<string, number>): number {
	let total = 0;
	for (const count of Object.values(byKind)) {
		total += count;
	}
	return total;
}

function newToolCount(candidates: IssueCandidates): number {
	return sumCounts(candidates.counts.newByKind);
}

/**
 * The stories with the one the subject names first. A headline cut in the
 * middle reads badly, so the first of the top stories whose short form
 * fits the subject whole leads; the email then opens with the same story.
 */
export function subjectStoryFirst<T extends { title: string }>(
	news: readonly T[]
): T[] {
	const leading = news.slice(0, SUBJECT_STORIES);
	const fitting = leading.find((story) =>
		wholeHeadline(story.title, TEXT_MAX.subject)
	);
	return fitting
		? [fitting, ...news.filter((story) => story !== fitting)]
		: [...news];
}

/** The top story, and how many new tools came with it. */
export function rulesSubject(input: WordingInput): string {
	const fresh = newToolCount(input.candidates);
	const tail =
		fresh > 0 ? `, plus ${plural(fresh, "new tool", "new tools")}` : "";
	const [top] = subjectStoryFirst(input.news);
	if (top) {
		const core = headlineCore(top.title, TEXT_MAX.subject);
		const withTail = `${core}${tail}`;
		return withTail.length <= TEXT_MAX.subject ? withTail : core;
	}
	const names = input.tools.slice(0, 2).map((tool) => tool.name);
	const subject = `New this ${input.kind === "weekly" ? "week" : "day"}: ${joinWords(names)}`;
	return names.length > 0 && subject.length <= TEXT_MAX.subject
		? subject
		: headlineCore(subject, TEXT_MAX.subject);
}

/** What the subject leaves out: the next story and the first tools. */
export function rulesPreheader(input: WordingInput): string {
	const parts: string[] = [];
	const second = input.news[1];
	if (second) {
		parts.push(headlineCore(second.title, 60));
	}
	for (const tool of input.tools.slice(0, 2)) {
		parts.push(tool.name);
	}
	if (parts.length === 0) {
		return "";
	}
	const line = `Also: ${joinWords(parts)}.`;
	return line.length <= TEXT_MAX.preheader
		? line
		: `${headlineCore(line, TEXT_MAX.preheader - 1)}.`;
}

/** "21 new entries (14 tools, 3 agent skills and 1 MCP server)". */
function newEntriesPhrase(byKind: Record<string, number>): string {
	const kinds = Object.keys(byKind).sort(
		(a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b)
	);
	const total = sumCounts(byKind);
	const parts = kinds
		.filter((kind) => (byKind[kind] ?? 0) > 0)
		.map((kind) => kindCount(kind, byKind[kind] ?? 0));
	if (parts.length === 1) {
		return parts[0] ?? "";
	}
	return `${plural(total, "new entry", "new entries")} (${joinWords(parts)})`;
}

/** The counts of the period and what follows, in two or three sentences. */
export function rulesIntro(input: WordingInput): string {
	const { candidates, kind } = input;
	const span = kind === "weekly" ? "This week" : "In the last day";
	const added = newToolCount(candidates);
	const stories = candidates.counts.news;
	const what: string[] = [];
	if (added > 0) {
		what.push(
			`${span} Update Night added ${newEntriesPhrase(candidates.counts.newByKind)}`
		);
	}
	if (stories > 0) {
		const storyPart = `${plural(stories, "news story", "news stories")} came in`;
		what.push(what.length > 0 ? storyPart : `${span} ${storyPart}`);
	}
	const first =
		what.length > 0
			? `${what.join(", and ")}.`
			: `${span} was quiet on Update Night.`;
	const below: string[] = [];
	if (input.news.length > 0) {
		below.push(plural(input.news.length, "story", "stories"));
	}
	if (input.tools.length > 0) {
		below.push(plural(input.tools.length, "tool", "tools"));
	}
	const second =
		below.length > 0
			? `Below are the ${joinWords(below)} that stood out, picked by what readers opened and saved.`
			: "";
	const third =
		added === 0 && input.tools.length > 0
			? "No new tools came in, so the tools are the ones readers opened most."
			: "";
	return cutAtSentence(
		[first, second, third].filter(Boolean).join(" "),
		TEXT_MAX.intro
	);
}

function toolPick(tool: ToolCandidate): IssueToolPick {
	return {
		entryId: tool.entryId,
		kind: tool.kind,
		slug: tool.slug,
		name: tool.name,
		tagline: tool.tagline,
		blurb: toolBlurb(tool),
		url: tool.url,
		...(tool.image ? { image: tool.image } : {}),
		...(tool.pricing ? { pricing: tool.pricing } : {}),
		...(tool.stars ? { stars: tool.stars } : {}),
	};
}

function newsPick(story: NewsCandidate): IssueNewsPick {
	return {
		newsId: story.newsId,
		title: story.title,
		blurb: newsBlurb(story),
		sourceName: story.sourceName,
		sourceUrl: story.sourceUrl,
		url: story.url,
		...(story.image ? { image: story.image } : {}),
		postedAt: story.postedAt,
	};
}

/** The whole issue in the rules wording, for the picks it is given. */
export function rulesWording(input: WordingInput): IssueContent {
	const { candidates, kind } = input;
	return {
		subject: rulesSubject(input),
		preheader: rulesPreheader(input),
		intro: rulesIntro(input),
		tools: input.tools.map(toolPick),
		news: input.news.map(newsPick),
		trending: candidates.trending.slice(0, ISSUE_SIZES[kind].trending),
		...(candidates.sponsor ? { sponsor: candidates.sponsor } : {}),
	};
}
