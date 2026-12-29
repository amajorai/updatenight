/**
 * Finds text taken over word for word. Pure.
 */

// Letters and digits of any script; Chinese and Japanese signs count one by one.
const WORD_RE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu;

/** Words in a row that count as a copied passage. */
export const COPIED_RUN_WORDS = 12;
/** Size of the word groups `copiedShare` compares. */
const SHARE_RUN_WORDS = 6;

export function textWords(text: string): string[] {
	return text.toLowerCase().match(WORD_RE) ?? [];
}

/** Every group of `size` words in a row. */
function wordRuns(text: string, size: number): string[] {
	const words = textWords(text);
	const runs: string[] = [];
	for (let start = 0; start + size <= words.length; start++) {
		runs.push(words.slice(start, start + size).join(" "));
	}
	return runs;
}

/** Whether `text` repeats COPIED_RUN_WORDS or more words in a row of `source`. */
export function hasCopiedRun(text: string, source: string): boolean {
	const known = new Set(wordRuns(source, COPIED_RUN_WORDS));
	return wordRuns(text, COPIED_RUN_WORDS).some((run) => known.has(run));
}

/** How much of `text` stands in `source` in the same words, 0 to 1. */
export function copiedShare(text: string, source: string): number {
	const runs = wordRuns(text, SHARE_RUN_WORDS);
	if (runs.length === 0) {
		return 0;
	}
	const known = new Set(wordRuns(source, SHARE_RUN_WORDS));
	return runs.filter((run) => known.has(run)).length / runs.length;
}
