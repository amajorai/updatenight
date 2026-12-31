import { describe, expect, it } from "bun:test";
import { type EmojiGroup, loadEmojiGroups } from "@updatenight/types/emoji";
import {
	emojiColumns,
	emojiGrid,
	foundGrid,
	parseRecentEmoji,
	parseSkinTone,
	RECENT_ID,
} from "./emoji-grid";

const plain = (emoji: string, name: string) => ({
	emoji,
	name,
	toned: false,
	words: "",
});
const hand = { emoji: "👍", name: "Thumbs up", toned: true, words: "" };
const groups: EmojiGroup[] = [
	{
		emojis: [plain("😀", "Grin"), plain("😂", "Joy"), hand],
		id: "smileys",
		label: "Smileys",
	},
	{ emojis: [plain("🐶", "Dog")], id: "nature", label: "Nature" },
];
const LIGHT = "\u{1F3FB}";

describe("the lines of the emoji picker", () => {
	it("know their place, so the list can jump to a group", () => {
		const { rows, starts } = emojiGrid({
			columns: 2,
			groups,
			recent: [],
			tone: "",
		});
		expect(rows.map(({ height, title, top }) => [title, top, height])).toEqual([
			["Smileys", 0, 36],
			["", 36, 44],
			["", 80, 44],
			["Nature", 124, 36],
			["", 160, 44],
		]);
		expect(starts).toEqual({ nature: 3, smileys: 0 });
		expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
	});

	it("start with the recently used ones, by name", () => {
		const { rows, starts } = emojiGrid({
			columns: 8,
			groups,
			recent: [`👍${LIGHT}`, "🐶"],
			tone: "",
		});
		expect(rows[0]?.title).toBe("Recently used");
		expect(rows[1]?.emojis).toEqual([
			{ emoji: `👍${LIGHT}`, name: "Thumbs up" },
			{ emoji: "🐶", name: "Dog" },
		]);
		expect(starts[RECENT_ID]).toBe(0);
		expect(starts.smileys).toBe(2);
	});

	it("have the skin tone, also in a search", () => {
		const { rows } = emojiGrid({
			columns: 8,
			groups,
			recent: [],
			tone: LIGHT,
		});
		expect(rows[1]?.emojis.map(({ emoji }) => emoji)).toEqual([
			"😀",
			"😂",
			`👍${LIGHT}`,
		]);
		expect(foundGrid([hand], 8, LIGHT)[0]?.emojis).toEqual([
			{ emoji: `👍${LIGHT}`, name: "Thumbs up" },
		]);
		expect(foundGrid([], 8, "")).toEqual([]);
	});

	it("name every emoji of the real list, also in a skin tone", async () => {
		const all = await loadEmojiGroups();
		const { rows } = emojiGrid({
			columns: 8,
			groups: all,
			recent: [],
			tone: LIGHT,
		});
		const shown = rows.flatMap((row) => row.emojis);
		const recent = emojiGrid({
			columns: shown.length,
			groups: all,
			recent: shown.map(({ emoji }) => emoji),
			tone: "",
		}).rows[1]?.emojis;
		expect(recent?.filter(({ emoji, name }) => emoji === name)).toEqual([]);
	});

	it("fit the screen", () => {
		expect(emojiColumns(374)).toBe(8);
		expect(emojiColumns(0)).toBe(1);
	});
});

describe("what the phone keeps of the picker", () => {
	it("reads the recently used ones and nothing broken", () => {
		expect(parseRecentEmoji('["🔥","👍"]')).toEqual(["🔥", "👍"]);
		expect(parseRecentEmoji('["🔥",3,""]')).toEqual(["🔥"]);
		for (const broken of [null, undefined, "", "{}", "no list"]) {
			expect(parseRecentEmoji(broken)).toEqual([]);
		}
		const many = JSON.stringify(Array.from({ length: 40 }, (_, at) => `${at}`));
		expect(parseRecentEmoji(many)).toHaveLength(24);
	});

	it("reads a skin tone that exists", () => {
		expect(parseSkinTone(LIGHT)).toBe(LIGHT);
		for (const other of [null, undefined, "", "dark"]) {
			expect(parseSkinTone(other)).toBe("");
		}
	});
});
