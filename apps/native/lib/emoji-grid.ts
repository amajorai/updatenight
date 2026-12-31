import {
	type Emoji,
	type EmojiGroup,
	MAX_RECENT_EMOJI,
	SKIN_TONES,
	withSkinTone,
} from "@updatenight/types/emoji";

import { bareEmoji } from "./post-reactions";
import { TOUCH_SIZE } from "./tray-place";

export const TITLE_HEIGHT = 36;
/** The id of the emoji the person used last, before the groups. */
export const RECENT_ID = "recent";

export interface GridEmoji {
	/** In the skin tone the person chose. */
	emoji: string;
	name: string;
}

/** One line of the picker: the title of a group, or some of its emoji. */
export interface GridRow {
	emojis: GridEmoji[];
	height: number;
	key: string;
	/** Empty for a line of emoji. */
	title: string;
	/** How far down the list it starts. */
	top: number;
}

interface Section {
	emojis: GridEmoji[];
	id: string;
	/** Empty for a list without a title, as the search shows. */
	label: string;
}

/** How many emoji fit next to each other. */
export function emojiColumns(width: number): number {
	return Math.max(1, Math.floor(width / TOUCH_SIZE));
}

function inTone(emojis: readonly Emoji[], tone: string): GridEmoji[] {
	return emojis.map((one) => ({
		emoji: withSkinTone(one, tone),
		name: one.name,
	}));
}

function gridOf(
	sections: readonly Section[],
	columns: number,
): { rows: GridRow[]; starts: Record<string, number> } {
	const rows: GridRow[] = [];
	const starts: Record<string, number> = {};
	let top = 0;
	const add = (row: Omit<GridRow, "top">) => {
		rows.push({ ...row, top });
		top += row.height;
	};
	for (const { emojis, id, label } of sections) {
		starts[id] = rows.length;
		if (label) {
			add({ emojis: [], height: TITLE_HEIGHT, key: id, title: label });
		}
		for (let first = 0; first < emojis.length; first += columns) {
			add({
				emojis: emojis.slice(first, first + columns),
				height: TOUCH_SIZE,
				key: `${id}:${first}`,
				title: "",
			});
		}
	}
	return { rows, starts };
}

/** Every emoji by group, the recently used ones first. */
export function emojiGrid({
	columns,
	groups,
	recent,
	tone,
}: {
	columns: number;
	groups: readonly EmojiGroup[];
	recent: readonly string[];
	tone: string;
}): { rows: GridRow[]; starts: Record<string, number> } {
	const names = new Map<string, string>();
	for (const { emojis } of groups) {
		for (const { emoji, name } of emojis) {
			names.set(bareEmoji(emoji), name);
		}
	}
	const used = recent.map((emoji) => ({
		emoji,
		name: names.get(bareEmoji(emoji)) ?? emoji,
	}));
	return gridOf(
		[
			...(used.length > 0
				? [{ emojis: used, id: RECENT_ID, label: "Recently used" }]
				: []),
			...groups.map(({ emojis, id, label }) => ({
				emojis: inTone(emojis, tone),
				id,
				label,
			})),
		],
		columns,
	);
}

/** The emoji a search found. */
export function foundGrid(
	found: readonly Emoji[],
	columns: number,
	tone: string,
): GridRow[] {
	const emojis = inTone(found, tone);
	return gridOf([{ emojis, id: "found", label: "" }], columns).rows;
}

/** The recently used emoji as kept on the phone; none when it is not a list. */
export function parseRecentEmoji(kept: string | null | undefined): string[] {
	try {
		const list: unknown = JSON.parse(kept ?? "[]");
		return Array.isArray(list)
			? list
					.filter((one): one is string => typeof one === "string" && one !== "")
					.slice(0, MAX_RECENT_EMOJI)
			: [];
	} catch {
		return [];
	}
}

/** The skin tone as kept on the phone; the yellow one for anything else. */
export function parseSkinTone(kept: string | null | undefined): string {
	return SKIN_TONES.find(({ id }) => id === kept)?.id ?? "";
}
