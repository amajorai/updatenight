/**
 * The standard emoji of the picker on the website and in the phone app: the
 * list by group, search by name, skin tones and the recently used ones. The
 * list is large, so it is loaded only when a picker opens.
 */

export interface Emoji {
	emoji: string;
	name: string;
	/** Whether it comes in the five skin tones. */
	toned: boolean;
	/** More words that find it. */
	words: string;
}

export interface EmojiGroup {
	emojis: Emoji[];
	id: string;
	label: string;
}

export interface SkinTone {
	/** What it adds to an emoji; empty for the yellow one. */
	id: string;
	label: string;
}

export const SKIN_TONES: readonly SkinTone[] = [
	{ id: "", label: "No skin tone" },
	{ id: "\u{1F3FB}", label: "Light" },
	{ id: "\u{1F3FC}", label: "Medium light" },
	{ id: "\u{1F3FD}", label: "Medium" },
	{ id: "\u{1F3FE}", label: "Medium dark" },
	{ id: "\u{1F3FF}", label: "Dark" },
];

/** How many recently used emoji are kept. */
export const MAX_RECENT_EMOJI = 24;

const TONED_MARK = "*";
const PERSON = /^\p{Emoji_Modifier_Base}$/u;
const TONE = /[\u{1F3FB}-\u{1F3FF}]/gu;
const JOINER = "\u200D";
/** Asks for the picture form; a tone takes its place. */
const PICTURE_FORM = "\uFE0F";
const HANDSHAKE = "\u{1F91D}";
const SPACES = /\s+/;

function readLine(line: string): Emoji {
	const [mark = "", name = "", words = ""] = line.split("\t");
	const toned = mark.endsWith(TONED_MARK);
	return {
		emoji: toned ? mark.slice(0, -TONED_MARK.length) : mark,
		name,
		toned,
		words,
	};
}

let loading: Promise<EmojiGroup[]> | null = null;

/** The emoji by group. Loaded once; a failed load can be tried again. */
export function loadEmojiGroups(): Promise<EmojiGroup[]> {
	loading ??= import("./emoji-list.json").then(
		({ default: { groups } }) =>
			groups.map(({ id, label, list }) => ({
				emojis: list.split("\n").map(readLine),
				id,
				label,
			})),
		(error: unknown) => {
			loading = null;
			throw error;
		}
	);
	return loading;
}

/** The emoji in a skin tone: every person in it, not what they hold. */
export function withSkinTone(
	{ emoji, toned }: Pick<Emoji, "emoji" | "toned">,
	tone: string
): string {
	if (!(toned && tone)) {
		return emoji;
	}
	const joined = emoji.includes(JOINER);
	let result = "";
	let justToned = false;
	for (const part of emoji) {
		if (justToned && part === PICTURE_FORM) {
			continue;
		}
		// Between two people the handshake keeps its own color.
		justToned = PERSON.test(part) && !(joined && part === HANDSHAKE);
		result += justToned ? part + tone : part;
	}
	return result;
}

/** How well an emoji fits one word of a search; 0 is not at all. */
function fitOf({ name: written, words }: Emoji, word: string): number {
	const name = written.toLowerCase();
	if (name === word) {
		return 5;
	}
	if (name.startsWith(word)) {
		return 4;
	}
	if (name.includes(` ${word}`)) {
		return 3;
	}
	if (words.startsWith(word) || words.includes(` ${word}`)) {
		return 2;
	}
	return name.includes(word) ? 1 : 0;
}

/** The emoji that fit every word, the best first. */
export function searchEmoji(
	groups: readonly EmojiGroup[],
	query: string
): Emoji[] {
	const asked = query.trim().toLowerCase().split(SPACES).filter(Boolean);
	if (asked.length === 0) {
		return [];
	}
	const found: { emoji: Emoji; fit: number }[] = [];
	for (const { emojis } of groups) {
		for (const emoji of emojis) {
			const fits = asked.map((word) => fitOf(emoji, word));
			// An emoji pasted in the search finds itself.
			const itself = emoji.emoji === query.trim().replace(TONE, "");
			if (itself || !fits.includes(0)) {
				found.push({ emoji, fit: fits.reduce((sum, fit) => sum + fit, 0) });
			}
		}
	}
	return found.toSorted((a, b) => b.fit - a.fit).map(({ emoji }) => emoji);
}

/** The recently used ones with this one first. */
export function addRecentEmoji(
	recent: readonly string[],
	emoji: string
): string[] {
	return [emoji, ...recent.filter((one) => one !== emoji)].slice(
		0,
		MAX_RECENT_EMOJI
	);
}
