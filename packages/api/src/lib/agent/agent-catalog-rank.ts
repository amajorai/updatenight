/**
 * How the agent orders what it finds in the directory. Three searches answer
 * a question: names that look like it, words in the text index and meaning.
 * Each gives its own order, and this file joins them into one. It reads no
 * database.
 */

/** A published entry as the name search knows it. */
export interface NamedEntry {
	id: string;
	name: string;
	slug: string;
}

const NOT_A_LETTER = /[^\p{L}\p{M}\p{N}]+/gu;
const ACCENTS = /\p{M}+/gu;
const WORD_BREAK = /[^\p{L}\p{M}\p{N}]+/u;
const COMPONENT_WORDS =
	/\b(?:blocks?|components?|hooks?|radix|react|shadcn|templates?|ui)\b/i;

// Words that say what kind of thing is wanted, or that it is wanted at all.
// Hundreds of entries hold them, so the word search goes without them.
const FILLER = new Set(
	`a about an and any anything app apps are best can component components do
	does exist find for from good have help i in is it kind know let library
	libraries like list looking me my need of on one or package packages
	please recommend search show software some something that the there thing
	to tool tools us use using want we website what which with you your`.split(
		/\s+/
	)
);

const NEAR_MIN_CHARS = 5;
const TWO_TYPOS_MIN_CHARS = 8;
const PART_MIN_CHARS = 3;
const START_MIN_CHARS = 4;
// The place of the first result weighs clearly more than that of the third.
const RANK_OFFSET = 10;

/** A name without case, accents, spaces and signs: "Shad CN" is "shadcn". */
export function nameKey(name: string): string {
	return name
		.normalize("NFD")
		.replace(ACCENTS, "")
		.toLowerCase()
		.replace(NOT_A_LETTER, "");
}

/** The words of a question that say something, or all when none does. */
export function tellingWords(query: string): string[] {
	const words = query.split(WORD_BREAK).filter(Boolean);
	const telling = words.filter((word) => !FILLER.has(word.toLowerCase()));
	return telling.length > 0 ? telling : words;
}

/** Whether a question is about parts of a page rather than whole tools. */
export function asksForComponents(query: string): boolean {
	return COMPONENT_WORDS.test(query);
}

/**
 * How many letters to change, add, drop or swap to get from one word to the
 * other, or `max + 1` when it takes more than `max`.
 */
export function typosBetween(a: string, b: string, max: number): number {
	if (Math.abs(a.length - b.length) > max) {
		return max + 1;
	}
	let before: number[] = [];
	let last = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			const change = a[i - 1] === b[j - 1] ? 0 : 1;
			let cost = Math.min(
				(last[j] ?? 0) + 1,
				(row[j - 1] ?? 0) + 1,
				(last[j - 1] ?? 0) + change
			);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				cost = Math.min(cost, (before[j - 2] ?? 0) + 1);
			}
			row.push(cost);
		}
		before = last;
		last = row;
	}
	return Math.min(last[b.length] ?? max + 1, max + 1);
}

function typosAllowed(key: string): number {
	if (key.length < NEAR_MIN_CHARS) {
		return 0;
	}
	return key.length < TWO_TYPOS_MIN_CHARS ? 1 : 2;
}

/** How far a name is from a wanted one, null when it is another name. */
function distance(wanted: string, name: string): number | null {
	if (wanted === name) {
		return 0;
	}
	const allowed = typosAllowed(wanted);
	const typos = typosBetween(wanted, name, allowed);
	if (typos <= allowed) {
		return typos;
	}
	return wanted.length >= START_MIN_CHARS && name.startsWith(wanted)
		? allowed + 1
		: null;
}

export interface NameMatches {
	/** Entries whose name is the whole question. */
	exact: string[];
	/** Entries whose name is almost the whole question, closest first. */
	near: string[];
	/** Entries whose name is a part of the question, longest name first. */
	part: string[];
}

/** One word, and two words in a row, as the keys of names. */
function partsOf(words: string[]): Set<string> {
	const keys = words.map(nameKey);
	const pairs = keys.slice(1).map((key, index) => `${keys[index]}${key}`);
	return new Set(
		[...keys, ...pairs].filter((key) => key.length >= PART_MIN_CHARS)
	);
}

function closest(wanted: string[], keys: string[]): number | null {
	let best: number | null = null;
	for (const want of wanted) {
		for (const key of keys) {
			const far = key ? distance(want, key) : null;
			if (far !== null && (best === null || far < best)) {
				best = far;
			}
		}
	}
	return best;
}

/** The entries whose name or slug the question holds, or nearly holds. */
export function matchNames(
	query: string,
	entries: readonly NamedEntry[]
): NameMatches {
	const words = tellingWords(query);
	const wanted = [...new Set([nameKey(query), nameKey(words.join(""))])].filter(
		(key) => key.length > 1
	);
	const parts = partsOf(words);
	const exact: string[] = [];
	const near: { far: number; id: string; length: number }[] = [];
	const part: { id: string; length: number }[] = [];
	for (const entry of entries) {
		const name = nameKey(entry.name);
		const far = closest(wanted, [name, nameKey(entry.slug)]);
		if (far === 0) {
			exact.push(entry.id);
		} else if (far !== null) {
			near.push({ far, id: entry.id, length: name.length });
		} else if (parts.has(name)) {
			part.push({ id: entry.id, length: name.length });
		}
	}
	return {
		exact,
		near: near
			.toSorted((a, b) => a.far - b.far || a.length - b.length)
			.map(({ id }) => id),
		part: part.toSorted((a, b) => b.length - a.length).map(({ id }) => id),
	};
}

export interface RankedList {
	ids: readonly string[];
	weight: number;
}

/**
 * One order from several: an entry scores in every list that holds it, more
 * the higher it stands, so what two searches agree on comes before what only
 * one of them found.
 */
export function joinRanked(lists: readonly RankedList[]): string[] {
	const scores = new Map<string, number>();
	for (const { ids, weight } of lists) {
		for (const [place, id] of [...new Set(ids)].entries()) {
			scores.set(
				id,
				(scores.get(id) ?? 0) + weight / (RANK_OFFSET + place + 1)
			);
		}
	}
	return [...scores.entries()]
		.toSorted((a, b) => b[1] - a[1])
		.map(([id]) => id);
}
