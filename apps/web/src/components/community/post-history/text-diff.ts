/**
 * What changed between two versions of a text, word by word. It gives plain
 * pieces of the texts and never markup, so nothing in a post can become HTML.
 */

export interface TextPart {
	kind: "added" | "removed" | "same";
	text: string;
}

/**
 * The most word pairs that are compared with each other. Over it (a long text
 * that is new from end to end) the changed part shows as one block, so the
 * comparison is always quick.
 */
export const MAX_WORD_PAIRS = 500_000;

/**
 * Spaces, an emoji with its parts, one character of a script without spaces
 * between words, a word, or any other single character.
 */
const TOKENS =
	/\s+|(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{M}|\u200d)+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{M}\p{N}_])+|./gsu;

/** Spaces inside a line; a new line keeps two changes apart. */
const INNER_SPACE = /^[^\S\n]+$/;

const tokensOf = (text: string): string[] => text.match(TOKENS) ?? [];

/**
 * Puts the pieces together. Within a change the removed words come before the
 * added ones, and changed words with only a space between them are one change.
 */
function partsWriter() {
	const parts: TextPart[] = [];
	let added = "";
	let removed = "";
	let space = "";

	function write(kind: TextPart["kind"], text: string) {
		if (!text) {
			return;
		}
		const last = parts.at(-1);
		if (last?.kind === kind) {
			last.text += text;
		} else {
			parts.push({ kind, text });
		}
	}

	function closeChange() {
		write("removed", removed);
		write("added", added);
		write("same", space);
		added = "";
		removed = "";
		space = "";
	}

	return {
		change(kind: "added" | "removed", text: string) {
			if (!text) {
				return;
			}
			added += space;
			removed += space;
			space = "";
			if (kind === "added") {
				added += text;
			} else {
				removed += text;
			}
		},
		finish() {
			closeChange();
			return parts;
		},
		same(text: string) {
			if ((added || removed) && !space && INNER_SPACE.test(text)) {
				space = text;
				return;
			}
			closeChange();
			write("same", text);
		},
	};
}

/** How many tokens the two lists share, from each place to their ends. */
function sharedCounts(before: string[], after: string[]) {
	const width = after.length + 1;
	const counts = new Uint32Array((before.length + 1) * width);
	for (let i = before.length - 1; i >= 0; i -= 1) {
		for (let j = after.length - 1; j >= 0; j -= 1) {
			const here = i * width + j;
			counts[here] =
				before[i] === after[j]
					? (counts[here + width + 1] ?? 0) + 1
					: Math.max(counts[here + width] ?? 0, counts[here + 1] ?? 0);
		}
	}
	return (i: number, j: number) => counts[i * width + j] ?? 0;
}

/** Writes the part between the shared start and the shared end. */
function writeMiddle(
	writer: ReturnType<typeof partsWriter>,
	before: string[],
	after: string[]
) {
	if (before.length * after.length > MAX_WORD_PAIRS) {
		writer.change("removed", before.join(""));
		writer.change("added", after.join(""));
		return;
	}
	const shared = sharedCounts(before, after);
	let i = 0;
	let j = 0;
	while (i < before.length && j < after.length) {
		const word = before[i] ?? "";
		if (word === after[j]) {
			writer.same(word);
			i += 1;
			j += 1;
		} else if (shared(i + 1, j) >= shared(i, j + 1)) {
			writer.change("removed", word);
			i += 1;
		} else {
			writer.change("added", after[j] ?? "");
			j += 1;
		}
	}
	writer.change("removed", before.slice(i).join(""));
	writer.change("added", after.slice(j).join(""));
}

/** The pieces of both texts in reading order. */
export function compareText(before: string, after: string): TextPart[] {
	const old = tokensOf(before);
	const now = tokensOf(after);
	const shortest = Math.min(old.length, now.length);
	let start = 0;
	while (start < shortest && old[start] === now[start]) {
		start += 1;
	}
	let end = 0;
	while (end < shortest - start && old.at(-1 - end) === now.at(-1 - end)) {
		end += 1;
	}
	const writer = partsWriter();
	writer.same(old.slice(0, start).join(""));
	writeMiddle(
		writer,
		old.slice(start, old.length - end),
		now.slice(start, now.length - end)
	);
	writer.same(old.slice(old.length - end).join(""));
	return writer.finish();
}
