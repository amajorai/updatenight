/**
 * Text helpers of the newsletter. Every word that reaches an issue goes
 * through cleanText: stored rows hold HTML, markdown, emoji and the odd em
 * dash, and an email shows none of them. The banned words check is here
 * too, so the writer and the tests read one list.
 */

const TAG_RE = /<[^<>]*>/g;
const MD_IMAGE_RE = /!\[([^\]]*)\]\([^)]*\)/g;
const MD_LINK_RE = /\[([^\]]+)\]\([^)]*\)/g;
// Stars, tildes and backticks mark emphasis anywhere; underscores only
// outside a word, so "pull_request_target" keeps its underscores.
const MD_EMPHASIS_RE = /(\*\*|\*|~~|`+)(\S(?:.*?\S)?)\1/g;
const MD_UNDERSCORE_RE =
	/(?<![\p{L}\p{N}_])(__?)(\S(?:.*?\S)?)\1(?![\p{L}\p{N}_])/gu;
const MD_LINE_MARK_RE = /^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm;
// "#" stays: it is part of names such as C# and F#.
const STRAY_MARK_RE = /[*`]+/g;
const EMOJI_RE =
	/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;
/**
 * The dashes are written by code point, so no source file carries the
 * character the owner does not want in any text.
 */
export const EM_DASH = String.fromCharCode(0x20_14);
const EN_DASH = String.fromCharCode(0x20_13);
const EM_DASH_RE = new RegExp(
	`\\s*(?:${EM_DASH}|\\s${EN_DASH}\\s|\\s--\\s)\\s*`,
	"g"
);
const WHITESPACE_RE = /\s+/g;
const SPACE_BEFORE_MARK_RE = /\s+([,.;:!?])/g;
const DOUBLE_COMMA_RE = /,\s*,/g;
const EXCLAIM_RE = /!+(?=\s|$)/g;
const SHOW_HN_RE = /^(?:show|launch|ask)\s+hn\s*:\s*/i;
/**
 * A Latin end mark ends a sentence only before a space or a CJK letter, so
 * "ARD 1.0", "Next.js" and "x.ai" stay whole. Chinese and Japanese put no
 * space after their own marks.
 */
const SENTENCE_SPLIT_RE =
	/(?<=[.!?])\s+(?=\S)|(?<=[.!?])(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])|(?<=[。！？])\s*(?=\S)/u;
const SENTENCE_END_RE = /[.!?。]$/u;
const TRAILING_PUNCT_RE = /[\s,;:-]+$/;
const LATIN_RE = /[A-Za-z]/g;
const CJK_RE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const DIGITS_RE = /\d[\d,.]*/g;
const URL_IN_TEXT_RE = /\b(?:https?:\/\/|www\.)\S+/i;

const ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
	"&nbsp;": " ",
};
const ENTITY_RE = /&(?:amp|lt|gt|quot|#39|apos|nbsp);/g;

/** Text without HTML tags and markdown marks, as a reader would see it. */
export function stripMarkup(value: string): string {
	return value
		.replace(TAG_RE, " ")
		.replace(ENTITY_RE, (entity) => ENTITIES[entity] ?? " ")
		.replace(MD_IMAGE_RE, "$1")
		.replace(MD_LINK_RE, "$1")
		.replace(MD_EMPHASIS_RE, "$2")
		.replace(MD_UNDERSCORE_RE, "$2")
		.replace(MD_LINE_MARK_RE, "")
		.replace(STRAY_MARK_RE, "");
}

function countMatches(value: string, pattern: RegExp): number {
	return value.match(pattern)?.length ?? 0;
}

/** The sentences of a text, each with its end mark. */
export function sentences(value: string): string[] {
	return value
		.split(SENTENCE_SPLIT_RE)
		.map((part) => part.trim())
		.filter(Boolean);
}

/**
 * Many repositories describe themselves in two languages. The issue is in
 * English, so when a text mixes sentences in Latin script with sentences in
 * Chinese, Japanese or Korean, only the Latin ones are kept. A part with
 * no letters at all ("100%.") is in neither script and stays.
 */
export function preferLatin(value: string): string {
	const parts = sentences(value);
	const kept = parts.filter((part) => {
		const cjk = countMatches(part, CJK_RE);
		return cjk === 0 || countMatches(part, LATIN_RE) > cjk;
	});
	const hasLatin = kept.some((part) => countMatches(part, LATIN_RE) > 0);
	if (!hasLatin || kept.length === parts.length) {
		return value;
	}
	return kept.join(" ");
}

/**
 * One line of clean text: no markup, no emoji, no em dash, single spaces,
 * and Latin sentences only when the text mixes scripts.
 */
export function cleanText(value: string | null | undefined): string {
	if (!value) {
		return "";
	}
	const plain = stripMarkup(value)
		.replace(EMOJI_RE, "")
		.replace(EM_DASH_RE, ", ")
		.replace(WHITESPACE_RE, " ")
		.replace(SPACE_BEFORE_MARK_RE, "$1")
		.replace(DOUBLE_COMMA_RE, ",")
		.trim();
	return preferLatin(plain).replace(TRAILING_PUNCT_RE, "").trim();
}

/** A sentence for the email: clean, calm (no exclamation marks), ended. */
export function cleanSentence(value: string | null | undefined): string {
	const text = cleanText(value).replace(EXCLAIM_RE, ".");
	if (!text || SENTENCE_END_RE.test(text)) {
		return text;
	}
	return `${text}.`;
}

/** The description of a trending row, without its "Show HN:" prefix. */
export function cleanTrendingText(value: string | null | undefined): string {
	return cleanSentence(cleanText(value).replace(SHOW_HN_RE, ""));
}

/** The first sentence of a text, cleaned. */
export function firstSentence(value: string | null | undefined): string {
	return cleanSentence(sentences(cleanText(value))[0] ?? "");
}

/**
 * A text cut to at most `max` characters: at the last sentence end that
 * fits when that keeps most of it, else at the last whole word with an
 * ellipsis. Never cuts inside a word.
 */
export function cutAtSentence(value: string, max: number): string {
	if (value.length <= max) {
		return value;
	}
	let kept = "";
	for (const sentence of sentences(value)) {
		const next = kept ? `${kept} ${sentence}` : sentence;
		if (next.length > max) {
			break;
		}
		kept = next;
	}
	if (kept.length >= max * 0.4) {
		return kept;
	}
	const room = value.slice(0, max - 1);
	const lastSpace = room.lastIndexOf(" ");
	const words = lastSpace > 0 ? room.slice(0, lastSpace) : room;
	return `${words.replace(TRAILING_PUNCT_RE, "")}…`;
}

/** A clean text cut to a length, the one step every stored field takes. */
export function clip(value: string | null | undefined, max: number): string {
	return cutAtSentence(cleanText(value), max);
}

const NON_WORD_RE = /[^\p{L}\p{N}\s]/gu;

/** The words of a title, lower case without punctuation, for comparing. */
export function titleWords(title: string): Set<string> {
	return new Set(
		title
			.toLowerCase()
			.replace(NON_WORD_RE, " ")
			.split(WHITESPACE_RE)
			.filter(Boolean)
	);
}

/** Overlap of two word sets: shared words over all words (Jaccard). */
export function wordOverlap(a: Set<string>, b: Set<string>): number {
	let shared = 0;
	for (const word of a) {
		if (b.has(word)) {
			shared++;
		}
	}
	const all = a.size + b.size - shared;
	return all === 0 ? 0 : shared / all;
}

/**
 * Words the owner does not want in the newsletter: hype, filler, greetings
 * and the "in this issue" kind of opening. Matched as whole words, any case.
 */
export const BANNED_PHRASES = [
	"revolutionary",
	"revolutionize",
	"revolutionise",
	"game-changing",
	"game changing",
	"game changer",
	"game-changer",
	"supercharge",
	"unleash",
	"delve",
	"dive in",
	"dive into",
	"deep dive",
	"groundbreaking",
	"cutting-edge",
	"next-level",
	"mind-blowing",
	"jaw-dropping",
	"seamless",
	"seamlessly",
	"elevate",
	"unlock",
	"transformative",
	"paradigm",
	"in this issue",
	"this week's issue",
	"welcome to",
	"hey there",
	"hi there",
	"hello",
	"happy friday",
	"happy saturday",
	"buckle up",
	"stay tuned",
	"must-have",
	"must-see",
] as const;

const REGEXP_SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

function escapeRegExp(value: string): string {
	return value.replace(REGEXP_SPECIAL_RE, "\\$&");
}

const BANNED_RE = new RegExp(
	`(?<![\\p{L}\\p{N}])(?:${BANNED_PHRASES.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`,
	"iu"
);
const BANNED_CHARS_RE = new RegExp(
	`[${EM_DASH}!]|\\p{Extended_Pictographic}`,
	"u"
);

/**
 * Why a text written by the model may not go out, or null when it may: a
 * banned word, an em dash, an exclamation mark, an emoji, or a link.
 */
export function bannedReason(text: string): string | null {
	const word = text.match(BANNED_RE);
	if (word) {
		return `uses "${word[0]}"`;
	}
	const mark = text.match(BANNED_CHARS_RE);
	if (mark) {
		return `uses "${mark[0]}"`;
	}
	if (URL_IN_TEXT_RE.test(text)) {
		return "holds a link";
	}
	return null;
}

const TRAILING_DOT_RE = /\.+$/;

function digitsOf(value: string): string[] {
	return (value.match(DIGITS_RE) ?? [])
		.map((number) => number.replaceAll(",", "").replace(TRAILING_DOT_RE, ""))
		.filter(Boolean);
}

/**
 * True when every number of a written text appears in the facts it was
 * written from: the model may repeat a number, never make one up.
 */
export function numbersSupported(text: string, facts: string): boolean {
	const known = new Set(digitsOf(facts));
	return digitsOf(text).every((number) => known.has(number));
}

/** "1,240": a whole number with thousands separators. */
export function formatCount(value: number): string {
	return Math.round(value).toLocaleString("en-US");
}

/** "12.4k" for big counts, the plain number below a thousand. */
export function shortCount(value: number): string {
	if (value < 1000) {
		return String(Math.round(value));
	}
	const thousands = value / 1000;
	return `${thousands >= 100 ? Math.round(thousands) : Number(thousands.toFixed(1))}k`;
}

/** "one, two and three". */
export function joinWords(words: readonly string[]): string {
	if (words.length <= 1) {
		return words[0] ?? "";
	}
	return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** How each kind of entry is named in an email, one and many. */
const KIND_NAMES: Record<string, { many: string; one: string }> = {
	tool: { one: "tool", many: "tools" },
	skill: { one: "agent skill", many: "agent skills" },
	mcp: { one: "MCP server", many: "MCP servers" },
	"component-library": {
		one: "component library",
		many: "component libraries",
	},
};

/** "MCP server", "Agent skill": the label of a kind, capitalised. */
export function kindLabel(kind: string): string {
	const name = KIND_NAMES[kind]?.one ?? "tool";
	return name.startsWith("MCP")
		? name
		: `${name[0]?.toUpperCase()}${name.slice(1)}`;
}

/** "3 agent skills". */
export function kindCount(kind: string, count: number): string {
	const names = KIND_NAMES[kind] ?? { one: "tool", many: "tools" };
	return plural(count, names.one, names.many);
}

/** The order kinds are counted in, the order of the site's navigation. */
export const KIND_ORDER = ["tool", "skill", "mcp", "component-library"];

const PRICING_LABELS: Record<string, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
};

/** "Open source", or null for a pricing the email does not show. */
export function pricingLabel(pricing: string | undefined): string | null {
	return pricing ? (PRICING_LABELS[pricing] ?? null) : null;
}

const ISSUE_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});
const PERIOD_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The local day of an issue written out, "Saturday, 5 December 2026". The
 * period key is already the local day, so it is read as a plain date.
 */
export function issueDate(periodKey: string): string {
	const match = periodKey.match(PERIOD_KEY_RE);
	if (!match) {
		return periodKey;
	}
	const [, year, month, day] = match;
	return ISSUE_DATE_FORMAT.format(
		new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
	);
}

/** "1 tool", "3 tools". */
export function plural(count: number, one: string, many: string): string {
	return `${formatCount(count)} ${count === 1 ? one : many}`;
}
