import { describe, expect, it } from "bun:test";
import {
	addRecentEmoji,
	loadEmojiGroups,
	MAX_RECENT_EMOJI,
	SKIN_TONES,
	searchEmoji,
	withSkinTone,
} from "./emoji.ts";
import { LIKE_EMOJI, QUICK_REACTIONS } from "./reactions.ts";

// The server takes only emoji that this finds, so every one offered must fit.
const SETS = "v";
const ONE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", SETS);
const groups = await loadEmojiGroups();
const all = groups.flatMap(({ emojis }) => emojis);

describe("the emoji list", () => {
	it("has only real emoji with a name, each once, in every skin tone", () => {
		const wrong = all.filter(
			(one) =>
				!one.name ||
				SKIN_TONES.some(({ id }) => !ONE_EMOJI.test(withSkinTone(one, id)))
		);
		expect(wrong).toEqual([]);
		expect(new Set(all.map(({ emoji }) => emoji)).size).toBe(all.length);
		expect(groups).toHaveLength(9);
	});

	it("has the heart and the quick reactions", () => {
		const listed = new Set(all.map(({ emoji }) => emoji));
		for (const emoji of [LIKE_EMOJI, ...QUICK_REACTIONS]) {
			expect(listed.has(emoji)).toBe(true);
		}
	});
});

describe("a skin tone", () => {
	it("goes on people and stays off everything else", () => {
		const dark = "\u{1F3FF}";
		const tone = (emoji: string, toned = true) =>
			withSkinTone({ emoji, toned }, dark);
		expect(tone("👍")).toBe("👍🏿");
		expect(tone("🕵️‍♀️")).toBe("🕵🏿‍♀️");
		expect(tone("🧑‍🤝‍🧑")).toBe("🧑🏿‍🤝‍🧑🏿");
		expect(tone("🔥", false)).toBe("🔥");
		expect(withSkinTone({ emoji: "👍", toned: true }, "")).toBe("👍");
	});
});

describe("the search", () => {
	const first = (query: string) => searchEmoji(groups, query)[0]?.emoji;

	it("finds an emoji by its name, by part of it and by other words", () => {
		expect(first("fire")).toBe("🔥");
		expect(first("Party Popper")).toBe("🎉");
		expect(searchEmoji(groups, "tada").map(({ emoji }) => emoji)).toContain(
			"🎉"
		);
		expect(searchEmoji(groups, "pol").map(({ name }) => name)).toContain(
			"flag Poland"
		);
		expect(first("👍🏽")).toBe("👍");
	});

	it("finds nothing for nothing and for words no emoji has", () => {
		expect(searchEmoji(groups, "  ")).toEqual([]);
		expect(searchEmoji(groups, "fire qwertz")).toEqual([]);
	});
});

describe("the recently used ones", () => {
	it("have the last one first, each once, and only so many", () => {
		expect(addRecentEmoji(["🔥", "👍"], "👍")).toEqual(["👍", "🔥"]);
		const many = all.slice(0, 40).map(({ emoji }) => emoji);
		expect(addRecentEmoji(many, "🎉")).toHaveLength(MAX_RECENT_EMOJI);
	});
});
