/** The parts of a post's Markdown that read as other words than they are. */
const MARKS_RE =
	/\\(?<escaped>[\\*_~[\]>\-.)#])|\[@(?<name>(?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/[a-z0-9][a-z0-9_-]{0,38}\)|\[(?<label>[^\]\n]{1,300})\]\((?<href>https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>]+|(?<mark>\*\*|~~|\*)(?=\S)(?<run>(?:\\.|[^\\\n]){1,500}?)(?<=\S)\k<mark>(?!\*)|(?<!\w)_(?=\S)(?<slanted>(?:\\.|[^\\\n]){1,500}?)(?<=\S)_(?!\w)/gi;
const ESCAPED_RE = /\\(.)/g;

interface Marks {
	escaped?: string;
	href?: string;
	label?: string;
	name?: string;
	run?: string;
	slanted?: string;
}

/** What one marked part reads as; an address stays as it is. */
function plain(all: string, marks: Marks): string {
	if (marks.escaped) {
		return marks.escaped;
	}
	if (marks.name) {
		return `@${marks.name.replace(ESCAPED_RE, "$1")}`;
	}
	if (marks.label && marks.href) {
		const words = postWords(marks.label);
		return words === marks.href ? words : `${words} (${marks.href})`;
	}
	const inner = marks.run ?? marks.slanted;
	return inner ? postWords(inner) : all;
}

/**
 * The words of a post without the Markdown marks the web editor saves, such
 * as **bold**, and with each saved mention as `@Name`. The phone app draws
 * a post as plain text, so the marks would show.
 */
export function postWords(body: string): string {
	return body.replace(MARKS_RE, (all: string, ...rest: unknown[]) =>
		plain(all, rest.at(-1) as Marks),
	);
}
