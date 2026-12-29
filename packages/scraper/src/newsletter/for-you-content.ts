/**
 * The For You issue of one member, chosen from the pool of the week by what
 * the member did on the site: what they picked, saved, shared, read and
 * asked to see more or less of, and the publishers they follow. Pure rules,
 * no model and no database (for-you-store.ts reads the signals).
 *
 * Only picks that fit the member are kept, and none they already touched. A
 * member with too few of them gets no email that week: an edition that does
 * not fit, or is almost empty, is never sent.
 */
import type { IssueContent } from "@updatenight/types/newsletter";
import { joinWords } from "./select-text.ts";
import { headlineCore, TEXT_MAX } from "./select-wording.ts";

/** How many picks one member gets at most. */
export const FOR_YOU_SIZE = { news: 4, tools: 5 } as const;
/** Fewer picks than this are not worth an email. */
export const FOR_YOU_MIN_PICKS = 3;

export type TasteAction =
	| "dwell"
	| "follow"
	| "more-like-this"
	| "not-interested"
	| "open"
	| "pick"
	| "save"
	| "share";

export interface TasteSignal {
	action: TasteAction;
	at: Date;
	/** What the item is about, as itemFeatures names it. */
	features: readonly string[];
	/** "entry:<id>" or "news:<id>"; left out for a followed publisher. */
	target?: string;
}

/** What an item is about: its publisher, categories, topics and tags. */
export interface ItemFacts {
	brand?: unknown;
	categories?: readonly unknown[];
	tags?: readonly unknown[];
	topics?: readonly unknown[];
}

const ACTION_WEIGHTS: Record<TasteAction, number> = {
	pick: 6,
	follow: 6,
	"more-like-this": 5,
	save: 4,
	share: 3,
	dwell: 2,
	open: 1.5,
	"not-interested": -8,
};

/** How much a shared publisher, category, topic or tag says about a fit. */
const GROUP_WEIGHTS: Record<string, number> = {
	brand: 1.2,
	cat: 1,
	topic: 0.6,
	tag: 0.5,
};

/** Choices a member made on purpose do not fade; the rest halves with age. */
const LASTING: ReadonlySet<TasteAction> = new Set<TasteAction>([
	"follow",
	"not-interested",
	"pick",
]);
const HALF_LIFE_MS = 21 * 86_400_000;
/** The most of a story's headline that the preheader shows. */
const STORY_PART_MAX = 60;

function keysOf(group: string, values: readonly unknown[] = []): string[] {
	return values.flatMap((value) => {
		const text = value == null ? "" : String(value).trim().toLowerCase();
		return text ? [`${group}:${text}`] : [];
	});
}

export function itemFeatures(facts: ItemFacts): string[] {
	return [
		...new Set([
			...keysOf("brand", [facts.brand]),
			...keysOf("cat", facts.categories),
			...keysOf("topic", facts.topics),
			...keysOf("tag", facts.tags),
		]),
	];
}

function weightOf(signal: TasteSignal, now: Date): number {
	const weight = ACTION_WEIGHTS[signal.action];
	if (LASTING.has(signal.action)) {
		return weight;
	}
	const age = Math.max(0, now.getTime() - signal.at.getTime());
	return weight * 0.5 ** (age / HALF_LIFE_MS);
}

/** How much the member likes each feature, from everything they did. */
function tasteOf(
	signals: readonly TasteSignal[],
	now: Date
): Map<string, number> {
	const taste = new Map<string, number>();
	for (const signal of signals) {
		const weight = weightOf(signal, now);
		for (const feature of signal.features) {
			taste.set(feature, (taste.get(feature) ?? 0) + weight);
		}
	}
	return taste;
}

function scoreOf(
	features: readonly string[],
	taste: ReadonlyMap<string, number>
): number {
	let score = 0;
	for (const feature of features) {
		const group = feature.slice(0, feature.indexOf(":"));
		score += (taste.get(feature) ?? 0) * (GROUP_WEIGHTS[group] ?? 0);
	}
	return score;
}

/** The items that fit, best first; equal ones stay in the pool's order. */
function fitting<T>(
	items: readonly T[],
	score: (item: T) => number,
	count: number
): T[] {
	return items
		.map((item) => ({ item, score: score(item) }))
		.filter((row) => row.score > 0)
		.toSorted((a, b) => b.score - a.score)
		.slice(0, count)
		.map((row) => row.item);
}

function subjectOf(content: Pick<IssueContent, "news" | "tools">): string {
	const names = content.tools.slice(0, 2).map((tool) => tool.name);
	const named = `For you this week: ${joinWords(names)}`;
	if (names.length > 0 && named.length <= TEXT_MAX.subject) {
		return named;
	}
	const [story] = content.news;
	return headlineCore(
		names.length > 0 || !story ? named : `For you this week: ${story.title}`,
		TEXT_MAX.subject
	);
}

function preheaderOf(content: Pick<IssueContent, "news" | "tools">): string {
	// Without tools the subject already names the first story.
	const story = content.news[content.tools.length > 0 ? 0 : 1];
	const parts = [
		...(story ? [headlineCore(story.title, STORY_PART_MAX)] : []),
		...content.tools.slice(2, 4).map((tool) => tool.name),
	];
	if (parts.length === 0) {
		return "";
	}
	const line = `Also: ${joinWords(parts)}.`;
	return line.length <= TEXT_MAX.preheader
		? line
		: `Also: ${headlineCore(parts[0] ?? "", STORY_PART_MAX)}.`;
}

/**
 * The issue of one member, or null when too little of the pool fits them.
 * `features` holds what each pool item is about, by "entry:<id>" and
 * "news:<id>"; an item without features never fits anybody.
 */
export function personalContent(
	pool: IssueContent,
	input: {
		features: ReadonlyMap<string, readonly string[]>;
		now: Date;
		signals: readonly TasteSignal[];
	}
): IssueContent | null {
	const { features, now, signals } = input;
	const taste = tasteOf(signals, now);
	const known = new Set(signals.map((signal) => signal.target));
	const score = (key: string) =>
		known.has(key) ? 0 : scoreOf(features.get(key) ?? [], taste);
	const tools = fitting(
		pool.tools,
		(tool) => score(`entry:${tool.entryId}`),
		FOR_YOU_SIZE.tools
	);
	const news = fitting(
		pool.news,
		(story) => score(`news:${story.newsId}`),
		FOR_YOU_SIZE.news
	);
	if (tools.length + news.length < FOR_YOU_MIN_PICKS) {
		return null;
	}
	return {
		subject: subjectOf({ tools, news }),
		preheader: preheaderOf({ tools, news }),
		intro: "",
		tools,
		news,
		trending: [],
		...(pool.sponsor ? { sponsor: pool.sponsor } : {}),
	};
}

/**
 * What an admin sees of a For You issue, in the preview and the test email:
 * the first picks of the pool, in the shape a member gets. No member's
 * signals are used for it.
 */
export function sampleContent(pool: IssueContent): IssueContent {
	const tools = pool.tools.slice(0, FOR_YOU_SIZE.tools);
	const news = pool.news.slice(0, FOR_YOU_SIZE.news);
	return {
		...pool,
		subject: subjectOf({ tools, news }),
		preheader: preheaderOf({ tools, news }),
		intro: "",
		tools,
		news,
		trending: [],
	};
}
