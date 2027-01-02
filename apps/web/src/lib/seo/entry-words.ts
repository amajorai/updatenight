import { formatTime } from "@updatenight/ui/lib/time-zone";
import { joinNames, numberText, pricingLabel } from "./landings-labels";

/**
 * What a tool, skill or MCP page says about its entry in one line: the short
 * "what it is" of the title, the description for search engines and the
 * summary on the page. All of it restates the listing.
 */

/** The facts of an entry these words are written from. */
export interface EntryWordsInput {
	brand?: { name: string } | null;
	categories?: string[];
	description?: string;
	github?: { stars?: number } | null;
	installSnippet?: string;
	name: string;
	pricing?: string;
	publishedAt?: string;
	tagline?: string;
}

const WHITESPACE = /\s+/g;
const EM_DASH = /\s*\u2014\s*/g;
const SENTENCE_END = /[.!?](?:\s|$)/;
const LEADING_ARTICLE = /^(?:an?|the)\s+/i;
/** What follows a name that the sentence starts with: "Zed is", "Zed: ". */
const SAYS_ITS_NAME = /^(?:\s+(?:is|are)\s+|\s*[:,|\u2013]\s*|\s+-\s+)/i;
/** Where a tagline can stop and still say what the thing is. */
const CLAUSE_START =
	/, |: | - | \u2013 | \(| (?:with|that|which|for|using|such as|so|without)\b/gi;
/** A line that ends in one of these was cut in the middle of a thought. */
const LOOSE_END =
	/(?:^|\s)(?:and|or|of|the|an?|to|in|on|by|from|as|is|your|any)$/i;
const FIRST_WORD = /^[a-z]+(?=\s|$)/;
const WHAT_MIN_LENGTH = 10;

/** The first sentence of a tagline, without the name and its first article. */
function firstSentence(name: string, tagline: string): string {
	const clean = tagline.replace(WHITESPACE, " ").replace(EM_DASH, ", ").trim();
	const end = clean.search(SENTENCE_END);
	let said = end === -1 ? clean : clean.slice(0, end);
	if (said.toLowerCase().startsWith(name.toLowerCase())) {
		const rest = said.slice(name.length);
		if (rest === "" || SAYS_ITS_NAME.test(rest)) {
			said = rest.replace(SAYS_ITS_NAME, "");
		}
	}
	return said.replace(LEADING_ARTICLE, "");
}

/**
 * What an entry is in at most `room` characters, from its tagline: all of it,
 * or the longest part that ends where a clause does. Empty when nothing
 * short enough says it.
 */
export function whatItIs(name: string, tagline: string, room: number): string {
	const said = firstSentence(name, tagline);
	const ends = [
		...[...said.matchAll(CLAUSE_START)].map((match) => match.index),
		said.length,
	];
	const fitting = ends
		.filter((end) => end >= WHAT_MIN_LENGTH && end <= room)
		.map((end) => said.slice(0, end).trim())
		.filter((part) => part.includes(" ") && !LOOSE_END.test(part));
	const longest = fitting.at(-1) ?? "";
	return longest.replace(
		FIRST_WORD,
		(word) => word.charAt(0).toUpperCase() + word.slice(1)
	);
}

/** The short facts of an entry, the ones people choose by first. */
function shortFacts(entry: EntryWordsInput): string[] {
	const stars = entry.github?.stars;
	const pricing = pricingLabel(entry.pricing ?? "");
	return [
		pricing === "Not stated" ? "" : pricing,
		stars ? `${numberText(stars)} GitHub stars` : "",
		entry.brand ? `by ${entry.brand.name}` : "",
		entry.installSnippet ? "with the install command" : "",
	].filter(Boolean);
}

const ENDS_SENTENCE = /[.!?]$/;

/**
 * The description of an entry page: its tagline and as many short facts as
 * fit in `max` characters after it.
 */
export function entryDescription(entry: EntryWordsInput, max: number): string {
	const said = (entry.tagline || entry.description || "")
		.replace(WHITESPACE, " ")
		.trim();
	const start = said && !ENDS_SENTENCE.test(said) ? `${said}.` : said;
	const facts = shortFacts(entry);
	for (let used = facts.length; used > 0; used--) {
		const line = facts.slice(0, used).join(", ");
		const full = `${start} ${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
		if (full.length <= max) {
			return full.trim();
		}
	}
	return said;
}

const KIND_SAID = {
	mcp: "an MCP server",
	skill: "an agent skill",
	tool: "a tool",
} as const;

const PRICING_SAID: Record<string, string> = {
	free: "is free",
	freemium: "has a free plan",
	"open-source": "is open source",
	paid: "is paid",
};

/**
 * A few sentences of facts about an entry: what kind of thing it is, by whom,
 * its price, its stars, since when it is listed and what comes close to it.
 */
export function entrySummary(
	kind: keyof typeof KIND_SAID,
	entry: EntryWordsInput,
	/** Names of its closest alternatives; none when it has too few. */
	closest: readonly string[] = []
): string {
	const by = entry.brand ? ` by ${entry.brand.name}` : "";
	const categories = entry.categories ?? [];
	const under =
		categories.length > 0 ? `, listed under ${joinNames(categories)}` : "";
	const stars = entry.github?.stars;
	const facts = [
		PRICING_SAID[entry.pricing ?? ""] ?? "",
		stars ? `has ${numberText(stars)} GitHub stars` : "",
	].filter(Boolean);
	const since = formatTime(entry.publishedAt, "date", "UTC");
	return [
		`${entry.name} is ${KIND_SAID[kind]}${by}${under}.`,
		facts.length > 0 ? `It ${facts.join(" and ")}.` : "",
		since ? `It has been on Update Night since ${since}.` : "",
		closest.length > 0 ? `The closest to it here: ${joinNames(closest)}.` : "",
	]
		.filter(Boolean)
		.join(" ");
}
