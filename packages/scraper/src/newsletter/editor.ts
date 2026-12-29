/**
 * The words of an issue. With the "ai" writer the model picks among the
 * candidates and writes the sentences; every fact, link and picture still
 * comes from the stored rows. Whatever the model gets wrong falls back to
 * the rules wording: the whole answer when it does not hold together, one
 * sentence when only that sentence breaks a rule. The rules writer needs
 * no model and is what an issue gets when none answers.
 */
import {
	aiLimitRetryAt,
	aiModelId,
	CLAUDE_MODEL_ID,
	queryObject,
} from "@updatenight/ai";
import type {
	IssueContent,
	IssueWriter,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { type ZodType, z } from "zod";
import { ISSUE_SIZES, type NewsletterSettings } from "./config.ts";
import {
	type IssueCandidates,
	kindCap,
	type NewsCandidate,
	pickWithVariety,
	type ToolCandidate,
} from "./select-score.ts";
import {
	bannedReason,
	cleanText,
	cutAtSentence,
	formatCount,
	issueDate,
	kindLabel,
	numbersSupported,
	plural,
	pricingLabel,
} from "./select-text.ts";
import { rulesWording, subjectStoryFirst, TEXT_MAX } from "./select-wording.ts";

/** How long the model may take to write one issue. */
export const EDITOR_TIMEOUT_MS = 180_000;

export interface WriteIssueInput {
	candidates: IssueCandidates;
	kind: NewsletterKind;
	periodKey: string;
	settings: Pick<NewsletterSettings, "writer">;
}

export interface WrittenIssue {
	content: IssueContent;
	writer: IssueWriter;
	/** The model that wrote the words, or null for the rules writer. */
	writerModel: string | null;
}

/** When the model was last at its limit: no call before this time. */
export interface AiPause {
	until: Date | null;
}

export interface EditorDeps {
	ask: <T>(prompt: string, system: string, schema: ZodType<T>) => Promise<T>;
	log: (message: string) => void;
	modelId: () => string;
	now: () => Date;
	pause: AiPause;
}

const sharedPause: AiPause = { until: null };

export const defaultEditorDeps: EditorDeps = {
	ask: async (prompt, system, schema) =>
		(
			await queryObject(prompt, system, schema, EDITOR_TIMEOUT_MS, {
				model: CLAUDE_MODEL_ID,
			})
		).object,
	log: (message) => console.warn(`[newsletter] ${message}`),
	modelId: () => aiModelId(CLAUDE_MODEL_ID),
	now: () => new Date(),
	pause: sharedPause,
};

/**
 * The model's brief. The owner dislikes newsletters that read as written
 * by a model, so it asks for an editor's plain, specific voice and lists
 * what such newsletters do wrong. The same rules are checked in code after
 * the answer arrives.
 */
export const EDITOR_SYSTEM = `You are the editor of Update Night, an email digest for working software developers about AI tools, agent skills, MCP servers and component libraries, and the news around them.

Write like a good trade-press editor: plain, specific and calm. Readers are busy engineers who decide in a few seconds whether a pick is worth a click.

Every blurb:
- One or two short sentences, at most ${TEXT_MAX.blurb} characters.
- Says what the thing does and who it is for, or what changed and what it means for a developer. Concrete nouns and verbs, no praise adjectives.
- Does not start with the name of the pick and does not repeat the headline of a story. Vary how blurbs open.
- Uses only facts in the candidate list. Never add a name, number, date, price, feature or link that is not there. When a fact is missing, leave it out.

Never use: hype words (revolutionary, game-changing, supercharge, unleash, delve, dive in, groundbreaking, cutting-edge, seamless, unlock, elevate, transformative), greetings or sign-offs, "in this issue", "this week we", exclamation marks, emoji, em dashes, questions, links.

Subject: under 60 characters, sentence case, names the one or two real headlines of the period (who did what). Not a question, not a teaser, not a list of everything.
Preheader: one line under ${TEXT_MAX.preheader} characters that adds what the subject leaves out.
Intro: two or three short sentences on what happened in the period, naming concrete items. No greeting, no welcome, no promise of what is below.

A weak blurb: "This powerful tool supercharges your workflow with seamless AI." A good blurb: "Reads a failed CI run, finds the change that broke it and opens a fix for review. Self-hosted and runs on your own models."`;

/** The model's answer, checked by shape and length before anything else. */
export function editorAnswerSchema(kind: NewsletterKind) {
	const size = ISSUE_SIZES[kind];
	return z.object({
		subject: z.string().trim().min(1).max(TEXT_MAX.subject),
		preheader: z.string().trim().max(TEXT_MAX.preheader),
		intro: z.string().trim().min(1).max(TEXT_MAX.intro),
		picks: z
			.array(
				z.object({
					id: z.string().trim().min(1),
					blurb: z.string().trim().min(1).max(TEXT_MAX.blurb),
				})
			)
			.min(1)
			.max(size.tools + size.news),
	});
}

export type EditorAnswer = z.infer<ReturnType<typeof editorAnswerSchema>>;

function toolFacts(id: string, tool: ToolCandidate): string {
	const labels = [kindLabel(tool.kind), pricingLabel(tool.pricing)];
	if (tool.stars) {
		labels.push(`${formatCount(tool.stars)} GitHub stars`);
	}
	labels.push(tool.fresh ? "new in this period" : "added earlier");
	if (tool.views > 0) {
		labels.push(plural(tool.views, "reader opened it", "readers opened it"));
	}
	if (tool.saves > 0) {
		labels.push(plural(tool.saves, "save", "saves"));
	}
	const lines = [
		`${id}. ${tool.name} (${labels.filter(Boolean).join(", ")})`,
		`   Tagline: ${tool.tagline}`,
	];
	if (tool.description) {
		lines.push(`   Description: ${tool.description}`);
	}
	if (tool.categories.length > 0) {
		lines.push(`   Categories: ${tool.categories.join(", ")}`);
	}
	return lines.join("\n");
}

function newsFacts(id: string, story: NewsCandidate): string {
	const day = issueDate(story.postedAt.slice(0, 10));
	const lines = [
		`${id}. ${story.title} (${story.sourceName}, ${day}, ${story.category})`,
	];
	if (story.summary) {
		lines.push(`   Summary: ${story.summary}`);
	}
	if (story.whyItMatters) {
		lines.push(`   Why it matters: ${story.whyItMatters}`);
	}
	return lines.join("\n");
}

/** The candidates as a numbered list with ids and facts, and the task. */
export function buildPrompt(input: WriteIssueInput): string {
	const { candidates, kind } = input;
	const size = ISSUE_SIZES[kind];
	const ids = candidateIds(candidates);
	const span = kind === "daily" ? "day" : "week";
	const counts = Object.entries(candidates.counts.newByKind)
		.map(([entryKind, count]) => `${count} ${kindLabel(entryKind)}`)
		.join(", ");
	const variety =
		kind === "weekly"
			? ` Take at most ${kindCap(size.tools)} tools of one kind (tool, agent skill, MCP server, component library) when others are on the list.`
			: "";
	return [
		`Write the ${kind} issue of ${issueDate(input.periodKey)}. It covers the last ${span}.`,
		`The ${span} held ${counts || "no new entries"} and ${plural(candidates.counts.news, "news story", "news stories")}.`,
		"",
		`Pick the ${size.news} stories and the ${size.tools} tools a developer should not miss, best first, and write one blurb for each pick. Pick fewer only when the list has fewer.${variety}`,
		"",
		"Answer as JSON with this shape:",
		'{"subject": "...", "preheader": "...", "intro": "...", "picks": [{"id": "N1", "blurb": "..."}, {"id": "T3", "blurb": "..."}]}',
		"Use the ids exactly as given. Stories first, then tools.",
		"",
		"STORIES",
		...[...ids.news].map(([id, story]) => newsFacts(id, story)),
		"",
		"TOOLS",
		...[...ids.tools].map(([id, tool]) => toolFacts(id, tool)),
	].join("\n");
}

/** The answer does not hold together; the rules write the whole issue. */
export class EditorAnswerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "EditorAnswerError";
	}
}

/** The ids the model sees: T1.. for tools and N1.. for stories. */
export function candidateIds(candidates: IssueCandidates): {
	news: Map<string, NewsCandidate>;
	tools: Map<string, ToolCandidate>;
} {
	return {
		tools: new Map(candidates.tools.map((tool, i) => [`T${i + 1}`, tool])),
		news: new Map(candidates.news.map((story, i) => [`N${i + 1}`, story])),
	};
}

/**
 * Checks what zod cannot: every id is one of the candidates, none twice,
 * and no section holds more than the issue does.
 */
export function checkAnswerIds(
	answer: EditorAnswer,
	candidates: IssueCandidates,
	kind: NewsletterKind
): { news: string[]; tools: string[] } {
	const ids = candidateIds(candidates);
	const tools: string[] = [];
	const news: string[] = [];
	const seen = new Set<string>();
	for (const pick of answer.picks) {
		const id = pick.id.trim().toUpperCase();
		if (seen.has(id)) {
			throw new EditorAnswerError(`picked ${id} twice`);
		}
		seen.add(id);
		if (ids.tools.has(id)) {
			tools.push(id);
		} else if (ids.news.has(id)) {
			news.push(id);
		} else {
			throw new EditorAnswerError(`picked ${id}, which is not a candidate`);
		}
	}
	const size = ISSUE_SIZES[kind];
	if (tools.length > size.tools || news.length > size.news) {
		throw new EditorAnswerError("picked more than the issue holds");
	}
	return { tools, news };
}

/**
 * A sentence of the model when it keeps the rules (banned words, numbers
 * that are in the facts), cleaned; else null, and the rules wording is used.
 */
function keepWritten(
	text: string,
	facts: string,
	max: number,
	extra?: (text: string) => string | null
): string | null {
	const reason = bannedReason(text) ?? extra?.(text) ?? null;
	if (reason || !numbersSupported(text, facts)) {
		return null;
	}
	const clean = cutAtSentence(cleanText(text), max);
	return clean || null;
}

const QUESTION_RE = /\?\s*$/;

function subjectRule(text: string): string | null {
	return QUESTION_RE.test(text) ? "is a question" : null;
}

/** Merges a valid answer with the rules wording into the issue content. */
export function contentFromAnswer(
	answer: EditorAnswer,
	input: WriteIssueInput,
	prompt: string
): IssueContent {
	const { candidates, kind } = input;
	const size = ISSUE_SIZES[kind];
	const picked = checkAnswerIds(answer, candidates, kind);
	const ids = candidateIds(candidates);
	const blurbs = new Map(
		answer.picks.map((pick) => [pick.id.trim().toUpperCase(), pick.blurb])
	);
	const toolId = new Map([...ids.tools].map(([id, tool]) => [tool, id]));
	const newsId = new Map([...ids.news].map(([id, story]) => [story, id]));
	// The model's order first, then the ranking, so a short pick list is
	// filled up rather than sent thin.
	const toolOrder = [
		...picked.tools.map((id) => ids.tools.get(id) as ToolCandidate),
		...candidates.tools,
	].filter((tool, i, all) => all.indexOf(tool) === i);
	const newsOrder = [
		...picked.news.map((id) => ids.news.get(id) as NewsCandidate),
		...candidates.news,
	].filter((story, i, all) => all.indexOf(story) === i);
	const cap = kind === "weekly" ? kindCap(size.tools) : size.tools;
	const tools = pickWithVariety(toolOrder, size.tools, cap);
	const news = newsOrder.slice(0, size.news);
	const rules = rulesWording({ ...input, tools, news });
	const written = (id: string | undefined, facts: string): string | null => {
		const blurb = id ? blurbs.get(id) : undefined;
		return blurb ? keepWritten(blurb, facts, TEXT_MAX.blurb) : null;
	};
	return {
		subject:
			keepWritten(answer.subject, prompt, TEXT_MAX.subject, subjectRule) ??
			rules.subject,
		preheader:
			keepWritten(answer.preheader, prompt, TEXT_MAX.preheader) ??
			rules.preheader,
		intro: keepWritten(answer.intro, prompt, TEXT_MAX.intro) ?? rules.intro,
		tools: rules.tools.map((tool, i) => ({
			...tool,
			blurb:
				written(toolId.get(tools[i] as ToolCandidate), factsOf(tools[i])) ??
				tool.blurb,
		})),
		news: rules.news.map((story, i) => ({
			...story,
			blurb:
				written(newsId.get(news[i] as NewsCandidate), factsOf(news[i])) ??
				story.blurb,
		})),
		trending: rules.trending,
		...(rules.sponsor ? { sponsor: rules.sponsor } : {}),
	};
}

function factsOf(candidate: ToolCandidate | NewsCandidate | undefined): string {
	return candidate ? JSON.stringify(candidate) : "";
}

function aiUsable(input: WriteIssueInput, deps: EditorDeps): boolean {
	// A For You issue is a pool of up to 50 picks, and each reader gets a few
	// of them with a subject of their own: the rules word every pick.
	if (input.settings.writer !== "ai" || input.kind === "for-you") {
		return false;
	}
	const until = deps.pause.until;
	return !(until && until.getTime() > deps.now().getTime());
}

function rulesIssue(input: WriteIssueInput): WrittenIssue {
	const { candidates, kind } = input;
	const size = ISSUE_SIZES[kind];
	const cap = kind === "weekly" ? kindCap(size.tools) : size.tools;
	const content = rulesWording({
		...input,
		tools: pickWithVariety(candidates.tools, size.tools, cap),
		news: subjectStoryFirst(candidates.news.slice(0, size.news)),
	});
	return { content, writer: "rules", writerModel: null };
}

/** The words of an issue from its candidates. Never throws for the model. */
export async function writeIssue(
	input: WriteIssueInput,
	deps: EditorDeps = defaultEditorDeps
): Promise<WrittenIssue> {
	const hasPicks = input.candidates.tools.length + input.candidates.news.length;
	if (!(hasPicks && aiUsable(input, deps))) {
		return rulesIssue(input);
	}
	try {
		const writerModel = deps.modelId();
		const prompt = buildPrompt(input);
		const answer = await deps.ask(
			prompt,
			EDITOR_SYSTEM,
			editorAnswerSchema(input.kind)
		);
		return {
			content: contentFromAnswer(answer, input, prompt),
			writer: "ai",
			writerModel,
		};
	} catch (error) {
		const retryAt = aiLimitRetryAt(error);
		if (retryAt) {
			deps.pause.until = retryAt;
		}
		const reason = error instanceof Error ? error.message : String(error);
		deps.log(
			`the model did not write the ${input.kind} issue ${input.periodKey}, rules wording used: ${reason.slice(0, 300)}`
		);
		return rulesIssue(input);
	}
}
