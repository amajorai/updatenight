import { describe, expect, it } from "bun:test";
import type { PostReaction } from "@updatenight/types/reactions";
import {
	chipWords,
	createReactionSender,
	hasReaction,
	isLikeEmoji,
	othersWords,
	withReaction,
} from "./post-reactions";

const thumbs = { count: 2, emoji: "👍", mine: false };
const fire = { count: 1, emoji: "🔥", mine: true };

describe("a reaction", () => {
	it("adds the person's own and takes it back", () => {
		expect(withReaction([thumbs], "👍", true)).toEqual([
			{ count: 3, emoji: "👍", mine: true },
		]);
		expect(withReaction([thumbs], "🎉", true)).toEqual([
			thumbs,
			{ count: 1, emoji: "🎉", mine: true },
		]);
		expect(withReaction([thumbs, fire], "🔥", false)).toEqual([thumbs]);
	});

	it("changes nothing the second time", () => {
		expect(withReaction([fire], "🔥", true)).toEqual([fire]);
		expect(withReaction([thumbs], "👍", false)).toEqual([thumbs]);
		expect(withReaction([], "👍", false)).toEqual([]);
	});

	it("is the person's only when they chose it", () => {
		expect(hasReaction([thumbs, fire], "🔥")).toBe(true);
		expect(hasReaction([thumbs, fire], "👍")).toBe(false);
	});

	it("is a like when it is the heart, in both its forms", () => {
		expect(isLikeEmoji("\u2764\uFE0F")).toBe(true);
		expect(isLikeEmoji("\u2764")).toBe(true);
		expect(isLikeEmoji("💙")).toBe(false);
	});
});

describe("the words of reactions", () => {
	it("count one and many", () => {
		expect(chipWords(fire)).toBe("🔥, 1 reaction");
		expect(chipWords(thumbs)).toBe("👍, 2 reactions");
		expect(othersWords(0, 3)).toBe("");
		expect(othersWords(1, 3)).toBe("And 1 other");
		expect(othersWords(4, 3)).toBe("And 4 others");
		expect(othersWords(1, 0)).toBe("1 person");
		expect(othersWords(2, 0)).toBe("2 people");
	});
});

/** A server that answers when the test says so. */
function slowServer() {
	const sent: string[] = [];
	const shown: string[][] = [];
	const waiting: {
		answer: (reactions: PostReaction[]) => void;
		refuse: (error: Error) => void;
	}[] = [];
	const react = createReactionSender({
		send: (emoji, on) => {
			sent.push(`${emoji} ${on}`);
			return new Promise((answer, refuse) => {
				waiting.push({ answer, refuse });
			});
		},
		show: (reactions) => {
			shown.push(reactions.map((one) => `${one.emoji}${one.count}`));
		},
	});
	return { react, sent, shown, waiting };
}

const ignore = () => undefined;

describe("sending reactions", () => {
	it("shows two taps at once and sends them in turn", async () => {
		const { react, sent, shown, waiting } = slowServer();
		const done = react([thumbs], "👍", true, ignore);
		react([thumbs], "🔥", true, ignore);
		expect(shown.at(-1)).toEqual(["👍3", "🔥1"]);
		expect(sent).toEqual(["👍 true"]);

		// The first answer does not know the second tap yet.
		waiting[0]?.answer([{ count: 5, emoji: "👍", mine: true }]);
		await Bun.sleep(0);
		expect(shown.at(-1)).toEqual(["👍5", "🔥1"]);
		expect(sent).toEqual(["👍 true", "🔥 true"]);

		waiting[1]?.answer([{ count: 5, emoji: "👍", mine: true }, fire]);
		await done;
		expect(shown.at(-1)).toEqual(["👍5", "🔥1"]);
	});

	it("sends the last wish when a chip is tapped again on the way", async () => {
		const { react, sent, shown, waiting } = slowServer();
		const done = react([], "🔥", true, ignore);
		react([fire], "🔥", false, ignore);
		expect(shown.at(-1)).toEqual([]);
		waiting[0]?.answer([fire]);
		await Bun.sleep(0);
		expect(shown.at(-1)).toEqual([]);
		expect(sent).toEqual(["🔥 true", "🔥 false"]);
		waiting[1]?.answer([]);
		await done;
		expect(shown.at(-1)).toEqual([]);
	});

	it("goes back when it is refused, says why, and sends the next one", async () => {
		const { react, sent, shown, waiting } = slowServer();
		const errors: unknown[] = [];
		const done = react([thumbs], "🔥", true, (error) => errors.push(error));
		waiting[0]?.refuse(new Error("full"));
		await done;
		expect(shown.at(-1)).toEqual(["👍2"]);
		expect(errors).toEqual([new Error("full")]);

		react([thumbs], "👍", true, ignore);
		expect(sent.at(-1)).toBe("👍 true");
	});
});
