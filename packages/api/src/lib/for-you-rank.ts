/**
 * For you, the ranking. Every like, save, reply, share, open, read and card
 * action of a person is a signal; each signal credits the features of its
 * card (categories, maker or outlet, tags, topics, author, kind). Recent
 * signals count more: their weight halves every three weeks. The sum is the
 * person's taste, rebuilt on every load, so the feed follows what they do
 * now, the way TikTok's does. Candidates are then scored by that taste, how
 * popular and how fresh they are, spread out so no maker or category runs
 * for long, with one slot in five left for something new to explore.
 *
 * Pure: no database. for-you-data.ts reads the signals and the candidates.
 */

export type ForYouTargetType = "entry" | "news" | "post";

export type ForYouAction =
	| "pick"
	| "more-like-this"
	| "save"
	| "like"
	| "comment"
	| "share"
	| "dwell"
	| "open"
	| "view"
	| "not-interested";

/** What a signal is worth before it fades. Negative pushes away. */
export const ACTION_WEIGHT: Record<ForYouAction, number> = {
	pick: 6,
	"more-like-this": 5,
	save: 4,
	like: 3,
	comment: 3,
	share: 3,
	dwell: 2,
	open: 1.5,
	view: 1,
	"not-interested": -8,
};

/** Signals that never fade: what a person said outright. */
const LASTING: ReadonlySet<ForYouAction> = new Set(["pick", "not-interested"]);

/** Days after which a signal counts half. */
export const HALF_LIFE_DAYS = 21;

/**
 * The features of a card, as keys: `cat:<category>`, `kind:<kind>`,
 * `brand:<publisher id>` (maker of an entry, outlet of a story), `tag:<tag>`,
 * `topic:<topic>`, `author:<user id>`.
 */
export type FeatureKey = string;

export type FeatureGroup =
	| "cat"
	| "kind"
	| "brand"
	| "tag"
	| "topic"
	| "author";

/** How much a match in each group counts. */
export const GROUP_WEIGHT: Record<FeatureGroup, number> = {
	author: 1.4,
	brand: 1.2,
	cat: 1,
	kind: 0.3,
	tag: 0.5,
	topic: 0.6,
};

export function groupOf(key: FeatureKey): FeatureGroup | null {
	const group = key.slice(0, key.indexOf(":"));
	return group in GROUP_WEIGHT ? (group as FeatureGroup) : null;
}

/** Free-text groups, lowercased so "#AI" and "ai" are one feature. */
const FOLDED: ReadonlySet<FeatureGroup> = new Set(["kind", "tag", "topic"]);

const LEADING_HASH = /^#/;

/**
 * Trimmed. Tags, topics and kinds are lowercased; categories and ids keep
 * their case, since the catalog is looked up by them as stored.
 */
export function feature(
	group: FeatureGroup,
	value: unknown
): FeatureKey | null {
	if (value === undefined || value === null) {
		return null;
	}
	const trimmed = String(value).trim().replace(LEADING_HASH, "");
	const text = FOLDED.has(group) ? trimmed.toLowerCase() : trimmed;
	return text ? `${group}:${text}` : null;
}

/** The features of a card from its fields, deduplicated. */
export function featuresOf(fields: {
	author?: unknown;
	brand?: unknown;
	categories?: readonly unknown[];
	kind?: unknown;
	tags?: readonly unknown[];
	topics?: readonly unknown[];
}): FeatureKey[] {
	const keys = [
		...(fields.categories ?? []).map((value) => feature("cat", value)),
		feature("kind", fields.kind),
		feature("brand", fields.brand),
		...(fields.tags ?? []).map((value) => feature("tag", value)),
		...(fields.topics ?? []).map((value) => feature("topic", value)),
		feature("author", fields.author),
	];
	return [...new Set(keys.filter((key): key is FeatureKey => key !== null))];
}

/** One thing a person did, with the features of the card it was on. */
export interface ForYouSignal {
	action: ForYouAction;
	at: Date;
	features: FeatureKey[];
	/** What the reason line calls the card: a tool, an outlet, a person. */
	label: string;
	/** For a pick: whether it is a news source. */
	outlet?: boolean;
	/** `${type}:${id}` of the card. */
	target: string;
	/** The type of the card, for the wording of the reason. */
	type?: ForYouTargetType;
}

/** The line a row shows for why it is there, from the signal behind it. */
export function reasonFor(
	signal: Pick<ForYouSignal, "action" | "label" | "outlet" | "type">
) {
	const { label } = signal;
	switch (signal.action) {
		case "pick":
			return signal.outlet
				? `From ${label}, one of your sources`
				: `Because you love ${label}`;
		case "more-like-this":
			return `More like ${label}, as you asked`;
		case "save":
			return `Because you saved ${label}`;
		case "like":
			return `Because you liked ${label}`;
		case "comment":
			return `Because you replied to ${label}`;
		case "share":
			return `Because you shared ${label}`;
		default:
			return signal.type === "news"
				? `Because you read ${label}`
				: `Because you looked at ${label}`;
	}
}

interface Taste {
	/** Reason of the strongest positive signal behind the feature. */
	reason?: string;
	/** The card that reason is about, so that card does not cite itself. */
	reasonTarget?: string;
	reasonWeight: number;
	score: number;
}

/** The taste of one person: a score per feature, with its best reason. */
export interface ForYouProfile {
	/** Cards the person said no to, or already used, by `${type}:${id}`. */
	hidden: Set<string>;
	/** Cards that were only on screen a while: they sink, they do not go. */
	seen: Set<string>;
	/** How many signals went into it. */
	signals: number;
	taste: Map<FeatureKey, Taste>;
}

/** Only looked at: the card may come again, lower down. */
const GLANCES: ReadonlySet<ForYouAction> = new Set(["dwell", "view"]);

const DAY_MS = 86_400_000;

/** Weight of a signal at `now`: halves every HALF_LIFE_DAYS, unless lasting. */
export function signalWeight(
	signal: Pick<ForYouSignal, "action" | "at">,
	now: Date
) {
	const base = ACTION_WEIGHT[signal.action];
	if (LASTING.has(signal.action)) {
		return base;
	}
	const ageDays = Math.max(0, (now.getTime() - signal.at.getTime()) / DAY_MS);
	return base * 0.5 ** (ageDays / HALF_LIFE_DAYS);
}

export function buildProfile(
	signals: readonly ForYouSignal[],
	now: Date
): ForYouProfile {
	const taste = new Map<FeatureKey, Taste>();
	const hidden = new Set<string>();
	const seen = new Set<string>();
	for (const signal of signals) {
		// Said no, opened, saved, shared, liked or replied: For you is for
		// what comes next, so that card does not come again.
		if (GLANCES.has(signal.action)) {
			seen.add(signal.target);
		} else {
			hidden.add(signal.target);
		}
		const weight = signalWeight(signal, now);
		const reason = weight > 0 ? reasonFor(signal) : undefined;
		for (const key of signal.features) {
			const current = taste.get(key) ?? { reasonWeight: 0, score: 0 };
			current.score += weight;
			if (reason && weight > current.reasonWeight) {
				current.reason = reason;
				current.reasonTarget = signal.target;
				current.reasonWeight = weight;
			}
			taste.set(key, current);
		}
	}
	return { hidden, seen, signals: signals.length, taste };
}

/** Taste saturates: ten saves of one category do not drown everything else. */
function saturate(score: number) {
	return 10 * Math.tanh(score / 10);
}

/** The strongest features of a group, best first, for candidate lookups. */
export function topFeatures(
	profile: ForYouProfile,
	group: FeatureGroup,
	count: number
): string[] {
	return [...profile.taste.entries()]
		.filter(([key, taste]) => taste.score > 0 && groupOf(key) === group)
		.sort((a, b) => b[1].score - a[1].score || a[0].localeCompare(b[0]))
		.slice(0, count)
		.map(([key]) => key.slice(group.length + 1));
}

/** A card that could be shown. */
export interface ForYouCandidate<Payload = unknown> {
	/** The plain reason when no taste is behind it, e.g. "Popular in Coding". */
	fallbackReason: string;
	features: FeatureKey[];
	/** 0 to 1: how fresh it is (news and posts), 0 for catalog entries. */
	freshness: number;
	/** `${type}:${id}`. */
	key: string;
	payload: Payload;
	/** 0 to 1: how popular it is on the site. */
	popularity: number;
	type: ForYouTargetType;
}

export interface ScoredCandidate<Payload = unknown>
	extends ForYouCandidate<Payload> {
	affinity: number;
	/** The feature that put it there, for spreading rows out. */
	lead?: FeatureKey;
	reason: string;
	score: number;
}

/**
 * How much a card matches the taste: per group, the best positive match and
 * every negative one (a disliked maker weighs on all its cards).
 */
export function affinityOf(
	profile: ForYouProfile,
	features: readonly FeatureKey[],
	/** The card itself, which a reason never names ("because you saw this"). */
	self?: string
): { affinity: number; lead?: FeatureKey; reason?: string } {
	const best = new Map<FeatureGroup, { key: FeatureKey; value: number }>();
	let negative = 0;
	for (const key of features) {
		const group = groupOf(key);
		const taste = profile.taste.get(key);
		if (!(group && taste)) {
			continue;
		}
		const value = saturate(taste.score) * GROUP_WEIGHT[group];
		if (value < 0) {
			negative += value;
			continue;
		}
		const current = best.get(group);
		if (!current || value > current.value) {
			best.set(group, { key, value });
		}
	}
	let affinity = negative;
	let lead: { key: FeatureKey; value: number } | undefined;
	for (const match of best.values()) {
		affinity += match.value;
		// The reason names a match that says something: a kind alone does not.
		if (groupOf(match.key) !== "kind" && (!lead || match.value > lead.value)) {
			lead = match;
		}
	}
	const taste = lead ? profile.taste.get(lead.key) : undefined;
	return {
		affinity,
		lead: lead?.key,
		reason: taste && taste.reasonTarget !== self ? taste.reason : undefined,
	};
}

/** A card at or under this taste is cut. */
const DISLIKED = -4;

/** What a card already on screen a while loses: new cards go first. */
const SEEN_SINK = 6;

/** A card with taste under this is one to explore, not one that fits. */
const FITS = 0.5;

export function scoreCandidates<Payload>(
	profile: ForYouProfile,
	candidates: readonly ForYouCandidate<Payload>[],
	options: { exclude?: ReadonlySet<string>; random?: () => number } = {}
): ScoredCandidate<Payload>[] {
	const random = options.random ?? Math.random;
	const seen = new Set<string>();
	const out: ScoredCandidate<Payload>[] = [];
	for (const candidate of candidates) {
		if (
			seen.has(candidate.key) ||
			profile.hidden.has(candidate.key) ||
			options.exclude?.has(candidate.key)
		) {
			continue;
		}
		seen.add(candidate.key);
		const { affinity, lead, reason } = affinityOf(
			profile,
			candidate.features,
			candidate.key
		);
		if (affinity <= DISLIKED) {
			continue;
		}
		out.push({
			...candidate,
			affinity,
			lead,
			reason: affinity > FITS && reason ? reason : candidate.fallbackReason,
			// A little chance on top, so two loads are never the same list.
			score:
				affinity +
				2 * candidate.popularity +
				3 * candidate.freshness +
				0.6 * random() -
				(profile.seen.has(candidate.key) ? SEEN_SINK : 0),
		});
	}
	return out.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
}

/** Every EXPLORE_EVERY-th row is something outside the taste. */
export const EXPLORE_EVERY = 5;

/** The brand or author of a card, which should not repeat too close. */
function sourceOf(candidate: ScoredCandidate): FeatureKey | undefined {
	return candidate.features.find(
		(key) => key.startsWith("brand:") || key.startsWith("author:")
	);
}

/**
 * Far above any score: a source seen in the last four rows only comes back
 * when nothing else is left, however strong the taste for it.
 */
const SPACED_OUT = 100;

/** What a card is worth in the next slot, after the spacing rules. */
function spacedValue<Payload>(
	candidate: ScoredCandidate<Payload>,
	out: readonly ScoredCandidate<Payload>[],
	exploring: boolean
): number {
	let value = exploring
		? 2 * candidate.popularity + 3 * candidate.freshness
		: candidate.score;
	const source = sourceOf(candidate);
	if (source && out.slice(-4).some((row) => sourceOf(row) === source)) {
		value -= SPACED_OUT;
	}
	const lastThree = out.slice(-3);
	if (candidate.lead && lastThree.some((row) => row.lead === candidate.lead)) {
		value -= 1.5;
	}
	if (
		lastThree.length === 3 &&
		lastThree.every((row) => row.type === candidate.type)
	) {
		value -= 1;
	}
	return value;
}

/** The index of the card for the next slot, or -1 when none may take it. */
function bestNext<Payload>(
	pool: readonly ScoredCandidate<Payload>[],
	out: readonly ScoredCandidate<Payload>[],
	exploring: boolean
): number {
	let bestIndex = -1;
	let bestValue = Number.NEGATIVE_INFINITY;
	pool.forEach((candidate, index) => {
		if (exploring && candidate.affinity > FITS) {
			return;
		}
		const value = spacedValue(candidate, out, exploring);
		if (value > bestValue) {
			bestValue = value;
			bestIndex = index;
		}
	});
	return bestIndex;
}

/**
 * The rows in order: best first, but a maker, outlet or author waits four
 * rows before it comes again, a lead feature three, and a run of one card
 * type stops at three. With a taste, every fifth row explores.
 */
export function arrange<Payload>(
	scored: readonly ScoredCandidate<Payload>[],
	limit: number,
	options: { explore?: boolean } = {}
): ScoredCandidate<Payload>[] {
	const pool = [...scored];
	const out: ScoredCandidate<Payload>[] = [];
	const explore = options.explore ?? true;
	while (out.length < limit && pool.length > 0) {
		const slot = out.length;
		const exploring = explore && slot % EXPLORE_EVERY === EXPLORE_EVERY - 1;
		const bestIndex = bestNext(pool, out, exploring);
		if (bestIndex === -1) {
			// Nothing outside the taste: the slot goes to the best fit instead.
			if (exploring) {
				const [first] = pool.splice(0, 1);
				if (first) {
					out.push(first);
				}
				continue;
			}
			break;
		}
		const [chosen] = pool.splice(bestIndex, 1);
		if (chosen) {
			out.push(chosen);
		}
	}
	return out;
}

/** The whole ranking: taste, scores, then the arranged rows. */
export function rankForYou<Payload>(
	signals: readonly ForYouSignal[],
	candidates: readonly ForYouCandidate<Payload>[],
	options: {
		exclude?: ReadonlySet<string>;
		limit: number;
		now: Date;
		random?: () => number;
	}
): { profile: ForYouProfile; rows: ScoredCandidate<Payload>[] } {
	const profile = buildProfile(signals, options.now);
	const scored = scoreCandidates(profile, candidates, options);
	const rows = arrange(scored, options.limit, {
		explore: profile.taste.size > 0,
	});
	return { profile, rows };
}

/** 0 to 1 from GitHub stars: 10 is 0.2, 1,000 is 0.6, 100,000 is 1. */
export function starsPopularity(stars: unknown) {
	const count = typeof stars === "number" && stars > 0 ? stars : 0;
	return Math.min(1, Math.log10(count + 1) / 5);
}

/** 0 to 1 from likes and replies of a post. */
export function postPopularity(likes: number, replies: number) {
	return Math.min(1, Math.log2(1 + likes + 2 * replies) / 6);
}

/** 1 when new, halving every `halfLifeHours`. */
export function freshness(date: unknown, now: Date, halfLifeHours: number) {
	const time = date instanceof Date ? date.getTime() : Date.parse(String(date));
	if (Number.isNaN(time)) {
		return 0;
	}
	const hours = Math.max(0, (now.getTime() - time) / 3_600_000);
	return 0.5 ** (hours / halfLifeHours);
}
