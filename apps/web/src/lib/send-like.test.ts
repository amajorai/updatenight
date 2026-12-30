import { describe, expect, test } from "bun:test";
import { fakeFetch } from "../testing/fake-fetch";
import { type LikeState, pressedLike, sendLike, voteShown } from "./send-like";

const PATH = "/api/community/feed/p1/like";
const { answer, calls } = fakeFetch({ serverUrl: "https://api.example.test" });
const NOT_LIKED = { liked: false, likeCount: 2 };
const LIKED = { liked: true, likeCount: 3 };

const asked = () =>
	calls.map((call) => JSON.parse(String(call.init?.body)).liked);

/** A server that keeps one like and answers what it holds. */
function server() {
	answer((_url, init) => {
		const { liked } = JSON.parse(String(init?.body));
		return Response.json(liked ? LIKED : NOT_LIKED);
	});
}

describe("a press of the heart", () => {
	test("shows its count at once", () => {
		expect(pressedLike(NOT_LIKED)).toEqual(LIKED);
		expect(pressedLike(LIKED)).toEqual(NOT_LIKED);
		expect(pressedLike({ liked: true, likeCount: 0 }).likeCount).toBe(0);
	});

	test("says what is wanted, and shows what the server holds", async () => {
		server();
		const shown: LikeState[] = [];
		await sendLike(PATH, NOT_LIKED, true, (saved) => shown.push(saved));
		expect(asked()).toEqual([true]);
		expect(shown).toEqual([LIKED]);
	});

	test("waits for the one before it, and only the last is sent", async () => {
		server();
		const shown: LikeState[] = [];
		const show = (saved: LikeState) => shown.push(saved);
		const first = sendLike(PATH, NOT_LIKED, true, show);
		await sendLike(PATH, LIKED, false, show);
		await sendLike(PATH, NOT_LIKED, true, show);
		await sendLike(PATH, LIKED, false, show);
		await first;
		expect(asked()).toEqual([true, false]);
		expect(shown).toEqual([NOT_LIKED]);
	});

	test("that ends where the first one began sends nothing more", async () => {
		server();
		const show = () => undefined;
		const first = sendLike(PATH, NOT_LIKED, true, show);
		await sendLike(PATH, LIKED, false, show);
		await sendLike(PATH, NOT_LIKED, true, show);
		await first;
		expect(asked()).toEqual([true]);
	});

	test("that fails goes back to what was saved last", async () => {
		let failing = false;
		answer(() => {
			if (failing) {
				return new Response("no", { status: 500 });
			}
			failing = true;
			return Response.json(LIKED);
		});
		const shown: LikeState[] = [];
		const first = sendLike(PATH, NOT_LIKED, true, (saved) => shown.push(saved));
		await sendLike(PATH, LIKED, false, () => undefined);
		await expect(first).rejects.toThrow("API error 500");
		expect(shown).toEqual([LIKED]);

		// The next press starts anew.
		server();
		await sendLike(PATH, LIKED, false, (saved) => shown.push(saved));
		expect(shown.at(-1)).toEqual(NOT_LIKED);
	});
});

describe("the vote to show", () => {
	test("is the one of the page when nothing was pressed", () => {
		expect(voteShown(NOT_LIKED, undefined)).toEqual(NOT_LIKED);
	});

	test("stays when Back shows the page from before it", () => {
		const made = { from: NOT_LIKED, vote: LIKED };
		expect(voteShown({ ...NOT_LIKED }, made)).toEqual(LIKED);
	});

	test("gives way to a page that was read later", () => {
		const made = { from: NOT_LIKED, vote: LIKED };
		const later = { liked: true, likeCount: 9 };
		expect(voteShown(later, made)).toEqual(later);
	});
});
