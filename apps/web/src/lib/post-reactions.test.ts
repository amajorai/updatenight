import { describe, expect, test } from "bun:test";
import {
	LIKE_EMOJI,
	MAX_REACTIONS_EACH,
	MAX_REACTIONS_ON_POST,
	type PostReaction,
} from "@updatenight/types";
import { fakeFetch } from "../testing/fake-fetch";
import {
	isLikeEmoji,
	sendReaction,
	whyNoRoom,
	withLiveCounts,
	withReaction,
} from "./post-reactions";

const { answer, calls } = fakeFetch({ serverUrl: "https://api.example.test" });

function reaction(emoji: string, count: number, mine = false): PostReaction {
	return { count, emoji, mine };
}

describe("live counts", () => {
	test("bring what others chose, and keep the viewer's own marked", () => {
		const shown = [reaction("👍", 1, true), reaction("🔥", 2)];
		expect(
			withLiveCounts(shown, [
				{ count: 3, emoji: "👍" },
				{ count: 1, emoji: "👏" },
			])
		).toEqual([reaction("👍", 3, true), reaction("👏", 1)]);
	});

	test("change nothing until there are some", () => {
		const shown = [reaction("👍", 1, true)];
		expect(withLiveCounts(shown, undefined)).toBe(shown);
		expect(withLiveCounts(shown, null)).toBe(shown);
	});
});

const asked = () => calls.map((call) => JSON.parse(String(call.init?.body)));

/** A server that keeps the reactions and answers what it holds. */
function server(reactions: PostReaction[]) {
	let held = reactions;
	answer((_url, init) => {
		const { emoji, on } = JSON.parse(String(init?.body));
		held = withReaction(held, emoji, on);
		return Response.json({ reactions: held });
	});
}

describe("the heart of the picker", () => {
	test("is the like, in both of its forms", () => {
		expect(isLikeEmoji(LIKE_EMOJI)).toBe(true);
		expect(isLikeEmoji("\u2764")).toBe(true);
		expect(isLikeEmoji("\u2764\uFE0F")).toBe(true);
		expect(isLikeEmoji("🧡")).toBe(false);
	});
});

describe("a press of a reaction", () => {
	const before = [reaction("🔥", 2), reaction("👍", 1, true)];

	test("shows its count at once and keeps the order", () => {
		expect(withReaction(before, "🔥", true)).toEqual([
			reaction("🔥", 3, true),
			reaction("👍", 1, true),
		]);
		expect(withReaction(before, "😂", true).at(-1)).toEqual(
			reaction("😂", 1, true)
		);
	});

	test("takes the last one off the post", () => {
		expect(withReaction(before, "👍", false)).toEqual([reaction("🔥", 2)]);
	});

	test("that changes nothing changes no count", () => {
		expect(withReaction(before, "👍", true)).toEqual(before);
		expect(withReaction(before, "🔥", false)).toEqual(before);
		expect(withReaction(before, "😂", false)).toEqual(before);
	});

	test("is told when there is no room", () => {
		const signs = [..."😀😁😂😃😄😅😆😇😈😉😊😋😌😍😎😏😐😑😒😓"];
		const full = signs
			.slice(0, MAX_REACTIONS_ON_POST)
			.map((sign) => reaction(sign, 1));
		expect(full).toHaveLength(MAX_REACTIONS_ON_POST);
		expect(whyNoRoom(full, "🔥")).toContain("no room");
		expect(whyNoRoom(full, "😀")).toBeNull();
		const mine = signs
			.slice(0, MAX_REACTIONS_EACH)
			.map((sign) => reaction(sign, 1, true));
		expect(whyNoRoom(mine, "🔥")).toContain(`${MAX_REACTIONS_EACH} reactions`);
		expect(whyNoRoom(mine.slice(1), "🔥")).toBeNull();
	});
});

describe("saving a reaction", () => {
	test("says what is wanted, and shows what the server holds", async () => {
		server([reaction("🔥", 5)]);
		const shown: PostReaction[][] = [];
		await sendReaction({
			before: [],
			emoji: "🔥",
			on: true,
			postId: "p1",
			show: (saved) => shown.push(saved),
		});
		expect(asked()).toEqual([{ emoji: "🔥", on: true }]);
		expect(shown).toEqual([[reaction("🔥", 6, true)]]);
	});

	test("waits for the one before it, and of each only the last is sent", async () => {
		server([]);
		const shown: PostReaction[][] = [];
		const press = (emoji: string, on: boolean) =>
			sendReaction({
				before: [],
				emoji,
				on,
				postId: "p2",
				show: (saved) => shown.push(saved),
			});
		await Promise.all([
			press("🔥", true),
			press("👍", true),
			press("🔥", false),
			press("👍", false),
			press("👍", true),
		]);
		expect(asked()).toHaveLength(3);
		// While others wait, what they want is shown already.
		expect(shown[0]).toEqual([reaction("👍", 1, true)]);
		expect(shown.at(-1)).toEqual([reaction("👍", 1, true)]);
	});

	test("that fails goes back to what was saved last", async () => {
		answer(() => new Response("no", { status: 500 }));
		const before = [reaction("👍", 1)];
		const shown: PostReaction[][] = [];
		const press = {
			before,
			emoji: "👍",
			on: true,
			postId: "p3",
			show: (saved: PostReaction[]) => shown.push(saved),
		};
		await expect(sendReaction(press)).rejects.toThrow("API error 500");
		expect(shown).toEqual([before]);

		// The next press starts anew.
		server(before);
		await sendReaction(press);
		expect(shown.at(-1)).toEqual([reaction("👍", 2, true)]);
	});
});
