/**
 * How the picks of an issue are ranked. Pure functions over plain objects,
 * so the rules are tested without a database; select.ts reads the rows and
 * hands them here.
 */
import type {
	IssueNewsPick,
	IssueSponsor,
	IssueToolPick,
	IssueTrendingPick,
} from "@updatenight/types/newsletter";
import { titleWords, wordOverlap } from "./select-text.ts";
import { urlKey } from "./select-urls.ts";

/** A tool the issue may hold, with the facts the writer may use. */
export interface ToolCandidate extends Omit<IssueToolPick, "blurb"> {
	categories: string[];
	/** The cleaned description, the source of the rules wording. */
	description: string;
	/** Published inside the window, not a fill from the most viewed. */
	fresh: boolean;
	saves: number;
	score: number;
	/** Comparable forms of its homepage and repository addresses. */
	sourceKeys: string[];
	views: number;
}

/** A story the issue may hold, with the facts the writer may use. */
export interface NewsCandidate extends Omit<IssueNewsPick, "blurb"> {
	category: string;
	score: number;
	/** The cleaned summary, the source of the rules wording. */
	summary: string;
	whyItMatters: string;
}

/** Everything one issue may be made of, ranked best first. */
export interface IssueCandidates {
	/** What the period held, for the intro. */
	counts: {
		/** New entries per kind, published inside the window. */
		newByKind: Record<string, number>;
		news: number;
	};
	news: NewsCandidate[];
	sponsor?: IssueSponsor;
	tools: ToolCandidate[];
	trending: IssueTrendingPick[];
}

/** The signals of one entry, read from the rows of the window. */
export interface ToolSignals {
	featured: boolean;
	hasImage: boolean;
	saves: number;
	stars: number;
	trending: boolean;
	views: number;
}

/**
 * Weights of the tool score. Views and saves are what readers did this
 * period, so they lead; stars say the wider world cares; a picture makes
 * the email; featured and trending are the team's and the scraper's word.
 */
export const TOOL_WEIGHTS = {
	view: 3,
	save: 4,
	star: 1.5,
	featured: 3,
	image: 2,
	trending: 2,
} as const;

export function scoreTool(signals: ToolSignals): number {
	return (
		TOOL_WEIGHTS.view * Math.log2(1 + signals.views) +
		TOOL_WEIGHTS.save * Math.log2(1 + signals.saves) +
		TOOL_WEIGHTS.star * Math.log10(1 + signals.stars) +
		(signals.featured ? TOOL_WEIGHTS.featured : 0) +
		(signals.hasImage ? TOOL_WEIGHTS.image : 0) +
		(signals.trending ? TOOL_WEIGHTS.trending : 0)
	);
}

/** Highest score first; equal scores keep their order. */
export function byScore<T extends { score: number }>(rows: readonly T[]): T[] {
	return [...rows].sort((a, b) => b.score - a.score);
}

/**
 * The most a weekly issue holds of one kind of entry, so six MCP servers
 * never crowd out everything else. Half the tool slots, rounded up.
 */
export function kindCap(size: number): number {
	return Math.ceil(size / 2);
}

/**
 * The first `size` rows in order, at most `cap` of one kind. When the other
 * kinds run out, the rest is filled in order whatever the kind: a short
 * issue is worse than a one-sided one.
 */
export function pickWithVariety<T extends { kind: string }>(
	ordered: readonly T[],
	size: number,
	cap: number
): T[] {
	const picked: T[] = [];
	const perKind = new Map<string, number>();
	const skipped: T[] = [];
	for (const row of ordered) {
		if (picked.length >= size) {
			break;
		}
		const count = perKind.get(row.kind) ?? 0;
		if (count >= cap) {
			skipped.push(row);
			continue;
		}
		perKind.set(row.kind, count + 1);
		picked.push(row);
	}
	for (const row of skipped) {
		if (picked.length >= size) {
			break;
		}
		picked.push(row);
	}
	return picked;
}

/** News categories that are worth more than an update or a thread. */
const STRONG_CATEGORIES = new Set([
	"launch",
	"funding",
	"acquisition",
	"research",
]);

export const NEWS_WEIGHTS = {
	image: 3,
	whyItMatters: 2,
	relatedEntry: 1,
	/** More related entries than this add nothing. */
	relatedMax: 3,
	strongCategory: 2,
} as const;

export interface NewsSignals {
	category: string;
	hasImage: boolean;
	hasWhy: boolean;
	related: number;
}

export function scoreNews(signals: NewsSignals): number {
	return (
		(signals.hasImage ? NEWS_WEIGHTS.image : 0) +
		(signals.hasWhy ? NEWS_WEIGHTS.whyItMatters : 0) +
		NEWS_WEIGHTS.relatedEntry *
			Math.min(signals.related, NEWS_WEIGHTS.relatedMax) +
		(STRONG_CATEGORIES.has(signals.category) ? NEWS_WEIGHTS.strongCategory : 0)
	);
}

/** At most this many stories of one outlet in an issue. */
export const PER_SOURCE_CAP = 2;

/** Titles that share this much of their words tell the same story. */
export const DUPLICATE_OVERLAP = 0.6;

/**
 * Stories best first (newer first on equal score), at most PER_SOURCE_CAP
 * per outlet, and without a story whose title repeats a better one.
 */
export function rankNews(rows: readonly NewsCandidate[]): NewsCandidate[] {
	const ordered = [...rows].sort(
		(a, b) => b.score - a.score || b.postedAt.localeCompare(a.postedAt)
	);
	const kept: NewsCandidate[] = [];
	const keptWords: Set<string>[] = [];
	const perSource = new Map<string, number>();
	for (const row of ordered) {
		const source = row.sourceName.trim().toLowerCase();
		const count = perSource.get(source) ?? 0;
		if (count >= PER_SOURCE_CAP) {
			continue;
		}
		const words = titleWords(row.title);
		if (
			keptWords.some((other) => wordOverlap(words, other) >= DUPLICATE_OVERLAP)
		) {
			continue;
		}
		perSource.set(source, count + 1);
		kept.push(row);
		keptWords.push(words);
	}
	return kept;
}

/**
 * Trending rows with the strongest signal first, without a repository that
 * is already among the tools of the issue.
 */
export function rankTrending(
	rows: readonly IssueTrendingPick[],
	tools: readonly Pick<ToolCandidate, "sourceKeys">[]
): IssueTrendingPick[] {
	const taken = new Set(tools.flatMap((tool) => tool.sourceKeys));
	return rows
		.filter((row) => {
			const key = urlKey(row.url);
			return !(key && taken.has(key));
		})
		.sort((a, b) => b.signal - a.signal);
}
