/**
 * "Picked for you": the few stories and tools of an issue closest to one
 * reader's topics and saves, each with the reason it was picked. The
 * weighing is the one the site's For you lists use (packages/db/src/for-you),
 * so a reader's email and their lists agree. A reader without an account,
 * or one we know nothing about, gets the general issue without the block.
 *
 * The send loop reads the candidates once per issue (forYouCandidates),
 * the profile once per reader (readerProfile), and picks with the pure
 * pickForReader.
 */
import { Entry, News } from "@updatenight/db";
import { readInterestProfile } from "@updatenight/db/for-you/profile";
import {
	type InterestFit,
	inSentence,
	interestFit,
} from "@updatenight/db/for-you/score";
import {
	entryFacets,
	matchTopics,
	newsFacets,
} from "@updatenight/db/for-you/topic-match";
import {
	hasKindSignal,
	hasTopicSignal,
	type InterestProfile,
} from "@updatenight/db/for-you/weights";
import { isObjectId } from "@updatenight/db/object-id";
import {
	INTEREST_TOPICS,
	type InterestTopicId,
} from "@updatenight/types/interests";
import type {
	IssueContent,
	IssueNewsPick,
	IssueToolPick,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import type { ReaderPicks } from "./template-props.ts";

/** How many picks the block holds at most, per kind of issue. */
export const FOR_YOU_PICKS: Record<NewsletterKind, number> = {
	weekly: 3,
	daily: 2,
};

/**
 * The least fit a pick needs. A ticked topic alone fits about 0.7 and one
 * fresh save about 0.4; a few views stay under it, so a reader who only
 * looked around gets the general issue.
 */
export const MIN_PICK_FIT = 0.3;

/** The most picks of one topic in the block, so it is never one subject. */
export const MAX_PICKS_PER_TOPIC = 2;

/** One pick of the issue with what matching reads of it. */
export interface ForYouCandidate<Pick> {
	/** The entry kind, for tools. */
	kind?: string;
	pick: Pick;
	/** Entries a story is about. */
	relatedEntryIds: readonly string[];
	topics: readonly InterestTopicId[];
}

/** The picks of one issue a reader's block is chosen from. */
export interface ForYouCandidates {
	stories: ForYouCandidate<IssueNewsPick>[];
	tools: ForYouCandidate<IssueToolPick>[];
}

/** The fields of an entry row the candidates read. */
export interface CandidateEntryRow {
	_id: { toString(): string };
	categories?: string[] | null;
	kind?: string;
	pricing?: string | null;
	tags?: string[] | null;
}

/** The fields of a news row the candidates read. */
export interface CandidateNewsRow {
	_id: { toString(): string };
	category?: string | null;
	relatedEntries?: { toString(): string }[] | null;
	topics?: string[] | null;
}

/** The candidates of an issue from its picks and the rows behind them. Pure. */
export function candidatesFrom(
	content: Pick<IssueContent, "news" | "tools">,
	entries: readonly CandidateEntryRow[],
	news: readonly CandidateNewsRow[]
): ForYouCandidates {
	const entryById = new Map(entries.map((row) => [row._id.toString(), row]));
	const newsById = new Map(news.map((row) => [row._id.toString(), row]));
	return {
		tools: content.tools.map((pick) => {
			const row = entryById.get(pick.entryId);
			return {
				pick,
				kind: pick.kind,
				relatedEntryIds: [],
				topics: row ? matchTopics(entryFacets(row)) : [],
			};
		}),
		stories: content.news.map((pick) => {
			const row = newsById.get(pick.newsId);
			return {
				pick,
				relatedEntryIds: (row?.relatedEntries ?? []).map((id) => id.toString()),
				topics: row ? matchTopics(newsFacets(row)) : [],
			};
		}),
	};
}

/** Reads the rows behind an issue's picks once, for every reader of the issue. */
export async function forYouCandidates(
	content: Pick<IssueContent, "news" | "tools">
): Promise<ForYouCandidates> {
	const entryIds = content.tools.map((pick) => pick.entryId).filter(isObjectId);
	const newsIds = content.news.map((pick) => pick.newsId).filter(isObjectId);
	const [entries, news] = await Promise.all([
		entryIds.length > 0
			? Entry.find({ _id: { $in: entryIds } })
					.select("kind categories tags pricing")
					.lean<CandidateEntryRow[]>()
			: [],
		newsIds.length > 0
			? News.find({ _id: { $in: newsIds } })
					.select("topics category relatedEntries")
					.lean<CandidateNewsRow[]>()
			: [],
	]);
	return candidatesFrom(content, entries, news);
}

/**
 * The interest profile of a reader with an account, or null when there is
 * nothing to pick by (no topics, no kinds, no saves): then the reader gets
 * the general issue. The database must be connected, as it is in the
 * server and the newsletter command.
 */
export async function readerProfile(
	userId: string | null,
	now: Date = new Date()
): Promise<InterestProfile | null> {
	if (!(userId && isObjectId(userId))) {
		return null;
	}
	const profile = await readInterestProfile(userId, now);
	const hasSignal =
		hasTopicSignal(profile) ||
		hasKindSignal(profile) ||
		Object.keys(profile.savedEntries).length > 0;
	return hasSignal ? profile : null;
}

/**
 * The line under the block's title: what the picks lean on, naming only
 * the reader's own ticked topics. "From AI agents and what you save."
 */
export function basisLine(profile: InterestProfile): string {
	const labels = INTEREST_TOPICS.filter(
		(topic) => profile.topicSources[topic.id]?.by === "picked"
	).map((topic) => inSentence(topic.label));
	const learns =
		profile.mode === "auto" && Object.keys(profile.savedEntries).length > 0;
	if (labels.length === 0) {
		return "From what you save and read on Update Night.";
	}
	if (labels.length > 2) {
		return learns
			? `From your ${labels.length} topics and what you save.`
			: `From ${labels[0]}, ${labels[1]} and ${labels.length - 2} more of your topics.`;
	}
	return learns
		? `From ${labels.join(", ")} and what you save.`
		: `From ${labels.join(" and ")}.`;
}

interface Scored {
	candidate:
		| { type: "story"; value: ForYouCandidate<IssueNewsPick> }
		| { type: "tool"; value: ForYouCandidate<IssueToolPick> };
	fit: InterestFit & { reason: string };
	/** Its place in the issue: stories first, then tools. */
	order: number;
}

function scoreAll(
	candidates: ForYouCandidates,
	profile: InterestProfile
): Scored[] {
	const scored: Scored[] = [];
	const add = (candidate: Scored["candidate"], id: string) => {
		const fit = interestFit(
			{
				id,
				kind: candidate.value.kind,
				relatedEntryIds: candidate.value.relatedEntryIds,
				topics: candidate.value.topics,
			},
			profile
		);
		if (fit.reason && fit.score >= MIN_PICK_FIT) {
			scored.push({
				candidate,
				fit: { ...fit, reason: fit.reason },
				order: scored.length,
			});
		}
	};
	for (const story of candidates.stories) {
		add({ type: "story", value: story }, story.pick.newsId);
	}
	for (const tool of candidates.tools) {
		add({ type: "tool", value: tool }, tool.pick.entryId);
	}
	return scored;
}

/**
 * The best story and the best tool first, when both fit and the block has
 * room for two, then the rest by fit. Tools carry many tags and so fit
 * more topics than a story does; without this a block would rarely hold
 * a story.
 */
function inPickOrder(ranked: readonly Scored[], size: number): Scored[] {
	const story = ranked.find((entry) => entry.candidate.type === "story");
	const tool = ranked.find((entry) => entry.candidate.type === "tool");
	const first = size >= 2 && story && tool ? [story, tool] : [];
	return [...first, ...ranked.filter((entry) => !first.includes(entry))];
}

/**
 * One reader's "Picked for you" block: the candidates that fit the
 * reader best, at most `size` and at most two of one topic, each with its
 * reason. Pure and deterministic. Empty lists mean the email leaves the
 * block out.
 */
export function pickForReader(
	candidates: ForYouCandidates,
	profile: InterestProfile,
	size: number
): ReaderPicks {
	const ranked = scoreAll(candidates, profile).sort(
		(a, b) => b.fit.score - a.fit.score || a.order - b.order
	);
	const perTopic = new Map<string, number>();
	const chosen: Scored[] = [];
	for (const entry of inPickOrder(ranked, size)) {
		if (chosen.length >= size) {
			break;
		}
		const topic = entry.fit.primaryTopic;
		const held = topic ? (perTopic.get(topic) ?? 0) : 0;
		if (topic && held >= MAX_PICKS_PER_TOPIC) {
			continue;
		}
		if (topic) {
			perTopic.set(topic, held + 1);
		}
		chosen.push(entry);
	}
	const picks: ReaderPicks = { stories: [], tools: [] };
	for (const entry of chosen) {
		const { candidate, fit } = entry;
		if (candidate.type === "story") {
			picks.stories.push({ ...candidate.value.pick, reason: fit.reason });
		} else {
			picks.tools.push({ ...candidate.value.pick, reason: fit.reason });
		}
	}
	if (chosen.length > 0) {
		picks.basis = basisLine(profile);
	}
	return picks;
}
