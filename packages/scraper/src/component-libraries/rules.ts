/**
 * Pure rules of the component sync: taglines, status, generic page data.
 */

export const MAX_TAGLINE_LENGTH = 90;
const EM_DASH_RE = /\s*\u2014\s*/g;
const EN_DASH_SPACED_RE = /\s+\u2013\s+/g;
const EN_DASH_RE = /\u2013/g;
const WHITESPACE_RE = /\s+/g;
const SENTENCE_END_RE = /^(.+?[.!?])(?:\s|$)/;
const TRAILING_PUNCTUATION_RE = /[\s,;:.!?-]+$/;
const FILLER_RE =
	/\b(beautiful(ly)?|stunning|gorgeous|awesome|amazing|delightful|powerful|modern|sleek|elegant|incredible|premium|fully customi[sz]able|pixel[- ]perfect|blazing(ly)? fast|cutting[- ]edge|state[- ]of[- ]the[- ]art|next[- ]gen(eration)?|seamless(ly)?|effortless(ly)?)\b,?\s*/gi;
const LEADING_ARTICLE_RE = /^(a|an)\s+(\S)/i;
const VOWEL_RE = /[aeiou]/i;
const DOUBLE_SPACE_RE = / {2,}/g;
const SPACE_BEFORE_PUNCTUATION_RE = / ([,.;:!?])/g;
const DANGLING_AND_RE = /^(and|,)\s+/i;
const BROKEN_LIST_RE = /,\s*(and\s+)?(?=[,.]|$)/g;
const PLACEHOLDER_DESCRIPTION_RE =
	/^(an?|the)\s+(ui\s+|react\s+|vue\s+|svelte\s+)?(component|block)\.?$/i;
const TITLE_SEPARATOR_RE = /^\s+[-|:·]\s+(.+)$/;
/** Captured, so that split() keeps the separators. */
const TITLE_PARTS_RE = /(\s+[-|:·\u2013\u2014]\s+)/;
/** A template value nobody filled in, such as "{{title}}". */
const TEMPLATE_VALUE_RE = /\{\{|\}\}|\$\{|<%/;
const MAX_COMPONENT_TITLE_LENGTH = 60;

/** Replaces em and en dashes the way the catalog writes text. */
export function stripDashes(value: string): string {
	return value
		.replace(EM_DASH_RE, ", ")
		.replace(EN_DASH_SPACED_RE, ", ")
		.replace(EN_DASH_RE, "-");
}

/** "A accordion" after a filler word went: back to "An accordion". */
function fixArticle(value: string): string {
	const match = LEADING_ARTICLE_RE.exec(value);
	const article = match?.[1];
	const nextLetter = match?.[2];
	if (!(article && nextLetter)) {
		return value;
	}
	const wanted = VOWEL_RE.test(nextLetter) ? "an" : "a";
	const cased =
		article.charAt(0) === article.charAt(0).toUpperCase()
			? wanted.charAt(0).toUpperCase() + wanted.slice(1)
			: wanted;
	return cased + value.slice(article.length);
}

/**
 * A short clean tagline from a description: its first sentence, marketing
 * filler words removed, dashes replaced, at most 90 characters cut at a
 * word boundary. Empty when nothing is left.
 */
export function cleanTagline(description: string | undefined): string {
	if (!description) {
		return "";
	}
	const flat = stripDashes(description).replace(WHITESPACE_RE, " ").trim();
	const sentence = SENTENCE_END_RE.exec(flat)?.[1] ?? flat;
	let tagline = sentence
		.replace(FILLER_RE, "")
		.replace(BROKEN_LIST_RE, "")
		.replace(DOUBLE_SPACE_RE, " ")
		.replace(SPACE_BEFORE_PUNCTUATION_RE, "$1")
		.replace(DANGLING_AND_RE, "")
		.trim();
	tagline = fixArticle(tagline);
	if (tagline.length > MAX_TAGLINE_LENGTH) {
		const cut = tagline.slice(0, MAX_TAGLINE_LENGTH + 1);
		const lastSpace = cut.lastIndexOf(" ");
		tagline = (
			lastSpace > 30
				? cut.slice(0, lastSpace)
				: cut.slice(0, MAX_TAGLINE_LENGTH)
		).replace(TRAILING_PUNCTUATION_RE, "");
	}
	if (!tagline) {
		return "";
	}
	return tagline.charAt(0).toUpperCase() + tagline.slice(1);
}

/**
 * A description that says something about the component, or "" for a
 * placeholder ("A ui component.") or a page title used as a description
 * ("Accordion - shadcn-ng"). Without one a component needs a preview to
 * be published.
 */
export function usefulDescription(
	description: string | undefined,
	name: string | undefined,
	libraryNames: ReadonlyArray<string | undefined> = []
): string {
	const text = description?.replace(WHITESPACE_RE, " ").trim() ?? "";
	if (!text || PLACEHOLDER_DESCRIPTION_RE.test(text)) {
		return "";
	}
	const lowerName = name?.trim().toLowerCase();
	if (!lowerName) {
		return text;
	}
	const lower = text.toLowerCase().replace(TRAILING_PUNCTUATION_RE, "");
	if (lower === lowerName) {
		return "";
	}
	// "{name} - {library}" or "{name} | {library}": the page title.
	const suffix = TITLE_SEPARATOR_RE.exec(
		lower.startsWith(lowerName) ? lower.slice(lowerName.length) : ""
	)?.[1];
	if (
		suffix &&
		libraryNames.some((value) => value?.trim().toLowerCase() === suffix)
	) {
		return "";
	}
	return text;
}

/**
 * The name of a component from the title of its page, without the name of the
 * library before or after it ("Dock | Acme UI" is "Dock"). Undefined for a
 * title that is no name: a template value or a long one.
 */
export function componentTitle(
	title: string | undefined,
	libraryNames: ReadonlyArray<string | undefined> = []
): string | undefined {
	if (!title || TEMPLATE_VALUE_RE.test(title)) {
		return;
	}
	const known = new Set(
		libraryNames.map((name) => name?.trim().toLowerCase()).filter(Boolean)
	);
	const isLibrary = (part: string | undefined) =>
		known.has(part?.trim().toLowerCase() ?? "");
	const parts = title.trim().split(TITLE_PARTS_RE);
	while (parts.length > 1 && isLibrary(parts.at(-1))) {
		parts.splice(-2);
	}
	while (parts.length > 1 && isLibrary(parts[0])) {
		parts.splice(0, 2);
	}
	const name = stripDashes(parts.join("")).trim();
	return name && name.length <= MAX_COMPONENT_TITLE_LENGTH ? name : undefined;
}

export interface ComponentStatusInput {
	description?: string;
	hasPreview: boolean;
	libraryPublished: boolean;
	name?: string;
}

/**
 * A component is published when its library is published and it has a
 * name plus a description or a preview; otherwise it is a draft.
 */
export function decideComponentStatus(
	input: ComponentStatusInput
): "published" | "draft" {
	return input.libraryPublished &&
		input.name?.trim() &&
		(Boolean(input.description?.trim()) || input.hasPreview)
		? "published"
		: "draft";
}

/**
 * Values (page descriptions or images) that many component pages of one
 * library share: the site-wide default, not something about one component.
 * A value counts as generic when at least three pages and at least a third
 * of the pages carry it, or when it equals one of `alsoGeneric`.
 */
export function genericValues(
	values: ReadonlyArray<string | undefined>,
	alsoGeneric: ReadonlyArray<string | undefined> = []
): Set<string> {
	const counts = new Map<string, number>();
	let total = 0;
	for (const value of values) {
		if (!value) {
			continue;
		}
		total++;
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	const generic = new Set<string>();
	for (const [value, count] of counts) {
		if (count >= 3 && count * 3 >= total) {
			generic.add(value);
		}
	}
	for (const value of alsoGeneric) {
		if (value) {
			generic.add(value);
		}
	}
	return generic;
}
