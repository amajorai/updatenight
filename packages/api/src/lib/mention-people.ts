import type { MentionPerson } from "@updatenight/types";

/** How many people the @ list shows. */
export const MENTION_LIMIT = 8;

/** The longest hint under a name, in letters. */
const HINT_LENGTH = 80;
const SPACE_RE = /\s+/g;
const WORD_START_RE = /[\s\-_.]/;
const ACCENTS_RE = /[\u0300-\u036f]/g;

/** What is read of a public profile for the @ list. */
export interface MentionRow {
	accountType?: string | null;
	bio?: string | null;
	displayName: string;
	handle: string;
	headline?: string | null;
	userId: string;
}

/** Who someone is in a few words: the headline, else the start of the bio. */
export function mentionHint(row: Pick<MentionRow, "bio" | "headline">): string {
	const words = (row.headline?.trim() || row.bio?.trim() || "").replace(
		SPACE_RE,
		" "
	);
	if (words.length <= HINT_LENGTH) {
		return words;
	}
	const cut = words.slice(0, HINT_LENGTH - 1);
	const space = cut.lastIndexOf(" ");
	return `${space > HINT_LENGTH / 2 ? cut.slice(0, space) : cut}…`;
}

/**
 * Some keyboards write an accent as a mark of its own, and many people type
 * a name without it: "jose" and "josé" both start "José", however it is saved.
 */
function withoutAccents(text: string): string {
	return text.normalize("NFD").replace(ACCENTS_RE, "").toLowerCase();
}

/**
 * How well a person fits what was typed after the @, lower is better: the
 * exact handle, then a handle that starts with it, a name that starts with
 * it, a word of the name that starts with it, then the rest.
 */
export function mentionRank(
	row: Pick<MentionRow, "displayName" | "handle">,
	q: string
): number {
	const query = withoutAccents(q);
	const handle = row.handle.toLowerCase();
	const name = withoutAccents(row.displayName);
	if (!query || handle === query) {
		return 0;
	}
	if (handle.startsWith(query)) {
		return 1;
	}
	if (name.startsWith(query)) {
		return 2;
	}
	const at = name.indexOf(query);
	if (at > 0 && WORD_START_RE.test(name[at - 1] ?? "")) {
		return 3;
	}
	return 4;
}

/** The rows of several reads as one list, each person once. */
export function uniqueRows(...lists: MentionRow[][]): MentionRow[] {
	const byUser = new Map<string, MentionRow>();
	for (const row of lists.flat()) {
		if (!byUser.has(row.userId)) {
			byUser.set(row.userId, row);
		}
	}
	return [...byUser.values()];
}

/**
 * Best matches first. People the viewer follows come before others of the
 * same fit, then shorter handles, then by handle.
 */
export function rankMentions(
	rows: MentionRow[],
	q: string,
	followed: ReadonlySet<string>
): MentionRow[] {
	return rows
		.map((row) => ({
			rank: mentionRank(row, q) * 2 - (followed.has(row.userId) ? 1 : 0),
			row,
		}))
		.toSorted(
			(a, b) =>
				a.rank - b.rank ||
				a.row.handle.length - b.row.handle.length ||
				a.row.handle.localeCompare(b.row.handle)
		)
		.slice(0, MENTION_LIMIT)
		.map(({ row }) => row);
}

/** One person as the list answers them: never an id or an email. */
export function toMentionPerson(
	row: MentionRow,
	followed: ReadonlySet<string>,
	images: ReadonlyMap<string, string>
): MentionPerson {
	return {
		accountType: row.accountType === "employer" ? "employer" : "builder",
		displayName: row.displayName,
		followed: followed.has(row.userId),
		handle: row.handle,
		hint: mentionHint(row),
		image: images.get(row.userId) ?? null,
	};
}
