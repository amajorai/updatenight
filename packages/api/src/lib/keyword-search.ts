// Keyword search on a MongoDB text index: the search that needs no provider
// key. This module only prepares the query and decides between the text match
// and the name match. It imports no database code; the caller passes in the
// two lookups.

export const KEYWORD_QUERY_MAX_LENGTH = 200;

/** The value MongoDB sorts and projects a text match by. */
export const TEXT_SCORE = { $meta: "textScore" } as const;

// The English stop words of the MongoDB text index. A query made of these
// alone can match nothing in the index.
const STOP_WORDS = new Set(
	`a about above after again against all am an and any are aren't as at be
	because been before being below between both but by can't cannot could
	couldn't did didn't do does doesn't doing don't down during each few for
	from further had hadn't has hasn't have haven't having he he'd he'll he's
	her here here's hers herself him himself his how how's i i'd i'll i'm i've
	if in into is isn't it it's its itself let's me more most mustn't my myself
	no nor not of off on once only or other ought our ours ourselves out over
	own same shan't she she'd she'll she's should shouldn't so some such than
	that that's the their theirs them themselves then there there's these they
	they'd they'll they're they've this those through to too under until up
	very was wasn't we we'd we'll we're we've were weren't what what's when
	when's where where's which while who who's whom why why's with won't would
	wouldn't you you'd you'll you're you've your yours yourself yourselves`.split(
		/\s+/
	)
);

const CONTROL_CHARACTERS = /\p{Cc}+/gu;
const WHITESPACE = /\s+/g;
const NOT_A_WORD = /[^\p{L}\p{N}']+/u;
const OUTER_APOSTROPHES = /^'+|'+$/g;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * The text of a user as it is searched: control characters out, runs of
 * white space folded to one space, trimmed, and cut at 200 characters.
 */
export function normalizeKeywordQuery(raw: string): string {
	const folded = raw
		.replace(CONTROL_CHARACTERS, " ")
		.replace(WHITESPACE, " ")
		.trim();
	return Array.from(folded).slice(0, KEYWORD_QUERY_MAX_LENGTH).join("").trim();
}

/**
 * The words of a query that can match: lower case, without stop words and
 * without anything that is not a letter or a digit. Each word once.
 */
export function keywordTerms(query: string): string[] {
	const terms = new Set<string>();
	for (const piece of query.toLowerCase().split(NOT_A_WORD)) {
		const word = piece.replace(OUTER_APOSTROPHES, "");
		if (word && !STOP_WORDS.has(word)) {
			terms.add(word);
		}
	}
	return [...terms];
}

/** Makes every character of a text match itself in a regular expression. */
export function escapeRegex(text: string): string {
	return text.replace(REGEX_SPECIAL, "\\$&");
}

/** A pattern that matches exactly `text` and nothing around it, in any case. */
export function sameText(text: string): RegExp {
	return new RegExp(`^${escapeRegex(text)}$`, "i");
}

/**
 * The `$or` clauses that match `text` literally, in any case, anywhere in
 * one of `fields`.
 */
export function anyFieldContains(
	text: string,
	fields: readonly string[]
): Record<string, RegExp>[] {
	const search = new RegExp(escapeRegex(text), "i");
	return fields.map((field) => ({ [field]: search }));
}

export interface KeywordPlan {
	/**
	 * Source of a regular expression that matches a value starting with the
	 * query, every character taken literally. Use it without case.
	 */
	prefixPattern: string;
	/** The normalized query. */
	query: string;
	/** What goes into `$text.$search`: the words, nothing a user can steer. */
	textSearch: string;
}

/**
 * Prepares a keyword search, or returns null when the query holds nothing to
 * search for (empty, only stop words, only symbols).
 */
export function planKeywordSearch(raw: string): KeywordPlan | null {
	const query = normalizeKeywordQuery(raw);
	const terms = keywordTerms(query);
	if (terms.length === 0) {
		return null;
	}
	return {
		prefixPattern: `^${escapeRegex(query)}`,
		query,
		textSearch: terms.join(" "),
	};
}

export interface KeywordLookups<T> {
	/** Rows whose name starts with the query, at most the limit of the caller. */
	byPrefix(prefixPattern: string): Promise<T[]>;
	/** Rows the text index finds, best first, at most the limit of the caller. */
	byText(textSearch: string): Promise<T[]>;
}

export interface KeywordResult<T> {
	items: T[];
	matched: "none" | "prefix" | "text";
}

/**
 * Runs a keyword search: the text index first, and the name match when the
 * text index finds nothing. A failing text lookup (the index is being
 * rebuilt) is reported to `onTextFailure` and answered by the name match.
 */
export async function runKeywordSearch<T>(
	raw: string,
	lookups: KeywordLookups<T>,
	onTextFailure?: (error: unknown) => void
): Promise<KeywordResult<T>> {
	const plan = planKeywordSearch(raw);
	if (!plan) {
		return { items: [], matched: "none" };
	}
	let byText: T[] = [];
	try {
		byText = await lookups.byText(plan.textSearch);
	} catch (error) {
		onTextFailure?.(error);
	}
	if (byText.length > 0) {
		return { items: byText, matched: "text" };
	}
	const byPrefix = await lookups.byPrefix(plan.prefixPattern);
	return { items: byPrefix, matched: byPrefix.length > 0 ? "prefix" : "none" };
}
