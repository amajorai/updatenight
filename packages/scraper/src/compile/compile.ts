/**
 * Compiles an article of our own for stories several outlets reported. One
 * question to the AI per article, at most `perDay` questions in a UTC day
 * and one per story in a day, also across restarts: the count is read from
 * the stories themselves, and a story is claimed before the AI is asked.
 */
import { z } from "zod";
import type { PipelineDeps } from "../bulk/deps.ts";
import { errorMessage } from "../error-text.ts";
import {
	buildCompilePrompt,
	COMPILE_SYSTEM,
	MIN_SOURCES,
	parseCompileAnswer,
} from "./rules.ts";
import { readStorySources, type StoredStory, storyLinks } from "./sources.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Older stories have left the top of the feed. */
const MAX_AGE_DAYS = 4;
/** Stories looked at in a run, and those whose pages it reads. */
const MAX_CANDIDATES = 60;
const MAX_READ = 12;
/** Questions about one story in all, each on another day. */
const MAX_ASKS = 3;
const ASK_TIMEOUT_MS = 180_000;

export const TOO_LITTLE = "too-little-material";
export const OTHER_EVENTS = "not-one-story";

export interface CompileResult {
	/** Questions asked to the AI. */
	asked: number;
	compiled: number;
	/** Stories that broke on the way: a source, the AI or the database. */
	failed: number;
	/** Answers that broke a rule, by story. */
	refused: number;
	/** Stories without enough to compile, or that are not one event. */
	skipped: number;
}

function startOfDay(now: Date): Date {
	return new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);
}

/** Whether asking about this story now can give something new. */
function isOpen(story: StoredStory, today: Date): boolean {
	const links = storyLinks(story).length;
	const state = story.compileState;
	if (links < MIN_SOURCES) {
		return false;
	}
	if (!state) {
		return true;
	}
	const askedToday =
		state.askedAt !== undefined && new Date(state.askedAt) >= today;
	const sameAsBefore = Boolean(state.skip) && state.sources === links;
	return !(askedToday || sameAsBefore) && (state.asks ?? 0) < MAX_ASKS;
}

async function loadCandidates(
	deps: PipelineDeps,
	today: Date
): Promise<StoredStory[]> {
	const stories = (await deps.models.News.find({
		status: "published",
		compiled: { $exists: false },
		"extraSources.0": { $exists: true },
		postedAt: { $gte: new Date(deps.now().getTime() - MAX_AGE_DAYS * DAY_MS) },
	})
		.select({
			compileState: 1,
			extraSources: 1,
			postedAt: 1,
			sourceName: 1,
			sourceUrl: 1,
			title: 1,
		})
		.sort({ postedAt: -1 })
		.limit(MAX_CANDIDATES)
		.lean()) as StoredStory[];
	return stories
		.filter((story) => isOpen(story, today))
		.toSorted((a, b) => storyLinks(b).length - storyLinks(a).length);
}

/** Sets fields of a story that has no article yet; answers whether it did. */
async function update(
	deps: PipelineDeps,
	story: StoredStory,
	fields: Record<string, unknown>,
	/** The compiler's own notes do not count as a change of the story. */
	options: { timestamps?: boolean } = { timestamps: false }
): Promise<boolean> {
	const result = await deps.models.News.updateOne(
		{
			_id: story._id,
			status: "published",
			compiled: { $exists: false },
			"compileState.askedAt": story.compileState?.askedAt ?? null,
		},
		{ $set: fields },
		options
	);
	return result.matchedCount === 1;
}

type Outcome = "asked-nothing" | "compiled" | "refused" | "skipped";

async function compileStory(
	deps: PipelineDeps,
	story: StoredStory,
	result: CompileResult
): Promise<Outcome> {
	const links = storyLinks(story).length;
	const sources = await readStorySources(deps, story);
	if (!sources) {
		await update(deps, story, {
			"compileState.skip": TOO_LITTLE,
			"compileState.sources": links,
		});
		return "skipped";
	}
	const askedAt = deps.now();
	const claimed = await update(deps, story, {
		"compileState.askedAt": askedAt,
		"compileState.asks": (story.compileState?.asks ?? 0) + 1,
		"compileState.model": deps.ai.extractModel,
		// A reason from an earlier look, with fewer sources, no longer counts.
		"compileState.skip": "",
		"compileState.sources": links,
	});
	if (!claimed) {
		return "asked-nothing";
	}
	result.asked++;
	const mine = { ...story, compileState: { askedAt } };
	const { object } = await deps.ai.queryObject(
		buildCompilePrompt(sources),
		COMPILE_SYSTEM,
		z.unknown(),
		ASK_TIMEOUT_MS,
		{ model: deps.ai.extractModel }
	);
	const answer = parseCompileAnswer(object, sources);
	if (answer.kind === "skip") {
		await update(deps, mine, { "compileState.skip": OTHER_EVENTS });
		return "skipped";
	}
	if (answer.kind === "refused") {
		deps.log(`compile: ${String(story._id)} refused: ${answer.reason}`);
		return "refused";
	}
	const saved = await update(
		deps,
		mine,
		{ compiled: { ...answer.article, compiledAt: deps.now() } },
		{}
	);
	return saved ? "compiled" : "asked-nothing";
}

/** Compiles articles until the day's questions are used up. */
export async function compileArticles(
	deps: PipelineDeps,
	perDay: number
): Promise<CompileResult> {
	const result: CompileResult = {
		asked: 0,
		compiled: 0,
		failed: 0,
		refused: 0,
		skipped: 0,
	};
	if (perDay <= 0) {
		return result;
	}
	const today = startOfDay(deps.now());
	const usedToday: number = await deps.models.News.countDocuments({
		"compileState.askedAt": { $gte: today },
	});
	const budget = perDay - usedToday;
	if (budget <= 0) {
		return result;
	}
	const candidates = await loadCandidates(deps, today);
	for (const story of candidates.slice(0, MAX_READ)) {
		if (result.asked >= budget) {
			break;
		}
		try {
			const outcome = await compileStory(deps, story, result);
			if (outcome !== "asked-nothing") {
				result[outcome]++;
			}
		} catch (error) {
			result.failed++;
			deps.log(`compile: ${String(story._id)} failed: ${errorMessage(error)}`);
			if (deps.ai.limitRetryAt(error)) {
				break;
			}
		}
	}
	return result;
}
