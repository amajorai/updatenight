/**
 * How a list of choices is searched and walked with the keyboard. Pure, so
 * the select field, the calendar's menus and the list of times act the same.
 */

export interface SelectOption<T extends string = string> {
	disabled?: boolean;
	/** More words the search finds this choice by. They are not shown. */
	keywords?: string;
	label: string;
	value: T;
}

/** A list longer than this gets a search field. */
export const SEARCH_FROM = 13;

const MARKS_RE = /\p{M}/gu;
const BREAKS_RE = /[\s_/,.()]+/g;
const PAGE = 10;

/** Text without capitals, accents and breaks, to compare with. */
export function searchText(text: string): string {
	return text
		.normalize("NFD")
		.replace(MARKS_RE, "")
		.toLowerCase()
		.replace(BREAKS_RE, " ")
		.trim();
}

/** The choices that hold every typed word, in their own order. */
export function findOptions<O extends SelectOption>(
	options: readonly O[],
	query: string
): readonly O[] {
	const words = searchText(query).split(" ").filter(Boolean);
	if (words.length === 0) {
		return options;
	}
	return options.filter(({ keywords = "", label }) => {
		const text = searchText(`${label} ${keywords}`);
		return words.every((word) => text.includes(word));
	});
}

/** The first choice that can be picked from `start` on, or -1. */
function pickable(
	options: readonly SelectOption[],
	start: number,
	step: -1 | 1
): number {
	for (let at = start; at >= 0 && at < options.length; at += step) {
		if (!options[at]?.disabled) {
			return at;
		}
	}
	return -1;
}

/**
 * Where a key moves to from the choice at `from` (-1 for none). Null for a
 * key that does not move; the same place at either end of the list.
 */
export function moveOption(
	options: readonly SelectOption[],
	from: number,
	key: string
): number | null {
	const last = options.length - 1;
	const to = (start: number, step: -1 | 1) => {
		const found = pickable(options, start, step);
		return found === -1 ? from : found;
	};
	switch (key) {
		case "ArrowDown":
		case "ArrowRight":
			return to(from + 1, 1);
		case "ArrowUp":
		case "ArrowLeft":
			return to(from === -1 ? last : from - 1, -1);
		case "Home":
			return to(0, 1);
		case "End":
			return to(last, -1);
		case "PageDown":
			return to(Math.min(from + PAGE, last), 1);
		case "PageUp":
			return to(Math.max(from - PAGE, 0), -1);
		default:
			return null;
	}
}

/**
 * Typing letters in a list without a search field: goes to the next choice
 * that starts with them. One letter again and again walks through its
 * choices, as in the browser's own menus.
 */
export function optionByLetters(
	options: readonly SelectOption[],
	from: number,
	typed: string
): number | null {
	const text = typed.toLowerCase();
	const first = text[0];
	if (!first) {
		return null;
	}
	const same = [...text].every((letter) => letter === first);
	const wanted = same ? first : text;
	const start = same ? from + 1 : Math.max(from, 0);
	for (let step = 0; step < options.length; step += 1) {
		const at = (start + step) % options.length;
		const option = options[at];
		if (
			option &&
			!option.disabled &&
			option.label
				.normalize("NFD")
				.replace(MARKS_RE, "")
				.toLowerCase()
				.startsWith(wanted)
		) {
			return at;
		}
	}
	return null;
}
