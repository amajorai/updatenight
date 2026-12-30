/** Long enough for any name, short enough for a subject and a heading. */
const NAME_MAX = 60;
const SPACES = /\s+/g;

/**
 * A name a person typed, for a mail: one line, cut when it is very long, and
 * undefined when nothing is left of it, so the words can do without it.
 */
export function mailName(name: string | null | undefined): string | undefined {
	const letters = [...(name ?? "").replace(SPACES, " ").trim()];
	if (letters.length <= NAME_MAX) {
		return letters.join("") || undefined;
	}
	return `${letters
		.slice(0, NAME_MAX - 3)
		.join("")
		.trimEnd()}...`;
}
