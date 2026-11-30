const MIN_NAME_LETTERS = 4;
/**
 * A one word name whose lower case form is written in this many stories is
 * a plain word there ("zero", "edit", "harness"), not a product.
 */
export const COMMON_IN_STORIES = 4;

const WORD_CHAR = "[\\p{L}\\p{N}]";
const LETTER_RE = /\p{L}/gu;
const UPPER_RE = /\p{Lu}/u;
const ONE_WORD_RE = /^\p{L}+$/u;
const LOWER_WORD_RE = /^\p{Ll}+$/u;
const LETTERS_AND_SPACES_RE = /^[\p{L} ]+$/u;
const UPPER_WORD_RE = /^\p{Lu}+$/u;
const WORDS_RE = /[\p{L}\p{N}]+/gu;
const SPACE_RE = /\s+/;
const ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;
const ONE_SPACE_RE = / /g;
const TOKEN_BEFORE_RE = /(\S+)\s+$/u;
const SENTENCE_END_RE = /(?:^|[.!?:;])$/u;
const TITLE_WORD_RE = /^\p{Lu}\p{Ll}+$/u;
const VERSION_TOKEN_RE = /^[\p{L}\p{N}.-]*\p{N}[\p{L}\p{N}]*$/u;
const NAME_WORD_AFTER_RE = /^\s+(\p{Lu}\p{Ll}+|\p{Lu}{2,})(?![\p{L}\p{N}])/u;
const QUOTE_BEFORE_RE = /(?:^|[\s(])['"‘“]$/u;
const QUOTE_AFTER_RE = /^['"’”](?![\p{L}\p{N}])/u;

/** Words after a product name that do not make it a longer name. */
const NAME_SUFFIXES = new Set(["API", "SDK", "CLI", "MCP", "IDE", "UI", "App"]);

/**
 * Words and product terms too common to mean one entry when a story says
 * them. An entry with such a name is linked only through its URL. Model
 * family names are here too: "Llama" in a story is Meta's model, not a
 * tool of that name.
 */
const COMMON_NAMES = new Set(
	"about agent agents ai always and android api app apple apps assistant audio auto backend base basic blocks board book bot bots browser build builder canvas card chat chart charts check claude clean cli client cloud code coder coding command commit compose computer context copilot core craft cursor dash dashboard data deep design desktop diff docs draft drive edge editor engine eval evals event express fast file files flow focus for form forms frame free gemini git glass graph grid guard hook hooks image index inbox infinite input kit lab labs lens light line link live llama local loop magic mail map maps markdown memory mesh meta mind mini mobile model models modern motion my native network new next node note notes notion open orbit page pages pilot pixel plan play plus pocket portal prompt prompts proxy pulse python query radar react record relay remote research review robot router rust scan scout screen sdk script search server shell shift signal sketch skill skills slack smart snap space spark speech stack stage start state stream studio style sync table task tasks term terminal test text the theme think thread tools trace track turbo type ui update use vector video view vision voice vault watch wave web whisper widget window work workflow workspace write writer".split(
		" "
	)
);

export interface NameMatcher {
	/** Global, so every place the name is written can be looked at. */
	pattern: RegExp;
	/** A one word name, checked for being part of a longer name. */
	single: boolean;
	/** All lower case names ("remark") are plain words in a summary. */
	titleOnly: boolean;
}

function letters(value: string): number {
	return value.match(LETTER_RE)?.length ?? 0;
}

function escapeRegExp(value: string): string {
	return value.replace(ESCAPE_RE, "\\$&");
}

export function nameKey(name: string): string {
	return name.trim().replace(SPACE_RE, " ").toLowerCase();
}

/**
 * Number of stories that write each word in lower case. Product names are
 * written with their capitals, so a name found here often is a plain word.
 */
export function lowerCaseWordCounts(
	texts: Iterable<string>
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const text of texts) {
		for (const word of new Set(text.match(WORDS_RE) ?? [])) {
			if (LOWER_WORD_RE.test(word)) {
				counts.set(word, (counts.get(word) ?? 0) + 1);
			}
		}
	}
	return counts;
}

/** Whether a name is specific enough to be matched in prose at all. */
export function isDistinctiveName(
	name: string,
	wordCounts: ReadonlyMap<string, number> = new Map()
): boolean {
	const trimmed = name.trim();
	if (letters(trimmed) < MIN_NAME_LETTERS) {
		return false;
	}
	const words = trimmed.toLowerCase().split(SPACE_RE);
	// A name made only of common words, like "Code Review", means nothing alone.
	if (words.every((word) => COMMON_NAMES.has(word))) {
		return false;
	}
	if (!ONE_WORD_RE.test(trimmed)) {
		return true;
	}
	return (wordCounts.get(trimmed.toLowerCase()) ?? 0) < COMMON_IN_STORIES;
}

export function nameMatcher(name: string): NameMatcher {
	const trimmed = name.trim().replace(SPACE_RE, " ");
	const single = ONE_WORD_RE.test(trimmed);
	const lower = LOWER_WORD_RE.test(trimmed);
	const end = `(?!${WORD_CHAR}|\\.\\p{N})`;
	// Names with digits or marks ("Kimi K3", "Next.js") are specific enough
	// to match in any case, and so are inner capitals ("MiMo").
	if (
		!LETTERS_AND_SPACES_RE.test(trimmed) ||
		(single && UPPER_RE.test(trimmed.slice(1)) && !UPPER_WORD_RE.test(trimmed))
	) {
		const body = escapeRegExp(trimmed).replace(ONE_SPACE_RE, "\\s+");
		return {
			pattern: new RegExp(`(?<!${WORD_CHAR})${body}${end}`, "giu"),
			single,
			titleOnly: false,
		};
	}
	// Plain words must appear as written ("Model Context Protocol", "PAUL"),
	// or capitalized at the start of a sentence ("Voxtype"), so prose like
	// "a chat UI" does not match "Chat UI". An all lower case name
	// ("remark") is a plain word in a summary and capitalized it is someone
	// else ("Moonshot" is not "moonshot"), so it counts only as written in a
	// title.
	const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
	const forms = lower ? [trimmed] : [...new Set([trimmed, capitalized])];
	const body = forms
		.map((form) => escapeRegExp(form).replace(ONE_SPACE_RE, "\\s+"))
		.join("|");
	return {
		pattern: new RegExp(`(?<!${WORD_CHAR})(?:${body})${end}`, "gu"),
		single,
		titleOnly: lower,
	};
}

/**
 * Whether the name at `index` is a part of a longer name: after a version
 * ("Gemini 4 Hydrogen", "GPT-5.3 Instant") or another capitalized word that
 * does not start the sentence ("Parakeet Redux"), or before a capitalized
 * word ("Moonshot AI").
 */
function partOfLongerName(text: string, index: number, length: number) {
	const before = text.slice(0, index);
	const previous = TOKEN_BEFORE_RE.exec(before);
	if (previous?.[1]) {
		const token = previous[1];
		const startsSentence = SENTENCE_END_RE.test(
			before.slice(0, previous.index).trimEnd()
		);
		if (VERSION_TOKEN_RE.test(token)) {
			return true;
		}
		if (TITLE_WORD_RE.test(token) && !startsSentence) {
			return true;
		}
	}
	const next = NAME_WORD_AFTER_RE.exec(text.slice(index + length));
	return Boolean(next?.[1] && !NAME_SUFFIXES.has(next[1]));
}

/**
 * Whether the name at `index` is written in quotes as a word of its own
 * ("tests 'Harbor' app"): news puts a code name or a new, unknown product in
 * quotes, so a one word name there is someone else's, not the catalog's.
 */
function quotedName(text: string, index: number, length: number): boolean {
	const before = text.slice(Math.max(0, index - 2), index);
	const after = text.slice(index + length, index + length + 2);
	return QUOTE_BEFORE_RE.test(before) && QUOTE_AFTER_RE.test(after);
}

export function nameFound(matcher: NameMatcher, text: string): boolean {
	for (const match of text.matchAll(matcher.pattern)) {
		const index = match.index ?? 0;
		const length = match[0].length;
		if (
			!(
				matcher.single &&
				(partOfLongerName(text, index, length) ||
					quotedName(text, index, length))
			)
		) {
			return true;
		}
	}
	return false;
}

/** Whether a one word name is written in quotes anywhere in the text. */
export function nameQuoted(matcher: NameMatcher, text: string): boolean {
	if (!matcher.single) {
		return false;
	}
	for (const match of text.matchAll(matcher.pattern)) {
		if (quotedName(text, match.index ?? 0, match[0].length)) {
			return true;
		}
	}
	return false;
}
