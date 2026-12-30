/**
 * A link with words of its own in a post, `[label](address)`. The editor has
 * no links, so there it stays the Markdown it is saved as, in a text marked
 * `namedLink`: its address shows, can be changed, and is saved again.
 */

const LINKS_RE = /\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g;
const LABEL_ESCAPE_RE = /\\(.)/g;

/** A part of a text, up to but not with the character at `end`. */
export interface TextRange {
	end: number;
	start: number;
}

/** Where the links with words of their own start and end in a text. */
export function savedLinks(text: string): TextRange[] {
	return Array.from(text.matchAll(LINKS_RE), (match) => ({
		end: match.index + match[0].length,
		start: match.index,
	}));
}

/** A text as people see it: of each link only the words. */
export function linkWords(text: string): string {
	return text.replace(LINKS_RE, (_all, label: string) =>
		label.replace(LABEL_ESCAPE_RE, "$1")
	);
}
