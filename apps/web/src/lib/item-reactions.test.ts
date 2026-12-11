import { beforeEach, describe, expect, it, mock } from "bun:test";

let answer: () => Promise<unknown> = async () => ({ items: {} });
const apiGet = mock((_path: string) => answer());
mock.module("@/src/lib/api", () => ({ apiGet }));

const {
	itemReactionKey,
	itemReactionOf,
	requestItemReaction,
	resetItemReactions,
	setItemReaction,
} = await import("./item-reactions.ts");

const STORY = itemReactionKey("news", "66db00000000000000000101");
const TOOL = itemReactionKey("entry", "66db00000000000000000102");

/** Past the moment rows that ask together share one request. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

beforeEach(() => {
	resetItemReactions();
	apiGet.mockClear();
	answer = async () => ({ items: {} });
});

describe("the like and reply counts of news and tools in the feed", () => {
	it("asks once for all the rows that come on screen together", async () => {
		answer = async () => ({
			items: { [STORY]: { commentCount: 2, liked: true, likeCount: 5 } },
		});
		requestItemReaction(STORY);
		requestItemReaction(TOOL);
		requestItemReaction(STORY);
		await settle();

		expect(apiGet).toHaveBeenCalledTimes(1);
		expect(decodeURIComponent(apiGet.mock.calls[0]?.[0] ?? "")).toBe(
			`/api/community/items/reactions?ids=${STORY},${TOOL}`
		);
		expect(itemReactionOf(STORY)).toEqual({
			commentCount: 2,
			liked: true,
			likeCount: 5,
		});
		// Nobody reacted to the tool yet: zero, not unknown.
		expect(itemReactionOf(TOOL)).toEqual({
			commentCount: 0,
			liked: false,
			likeCount: 0,
		});

		requestItemReaction(STORY);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	it("keeps a like made while the counts were on their way", async () => {
		let release: (value: unknown) => void = () => undefined;
		answer = () =>
			new Promise((resolve) => {
				release = resolve;
			});
		requestItemReaction(STORY);
		await settle();
		setItemReaction(STORY, { commentCount: 0, liked: true, likeCount: 1 });
		release({ items: {} });
		await settle();

		expect(itemReactionOf(STORY)?.liked).toBe(true);
	});

	it("asks again after a failed request", async () => {
		answer = () => Promise.reject(new Error("offline"));
		requestItemReaction(STORY);
		await settle();
		expect(itemReactionOf(STORY)).toBeUndefined();

		answer = async () => ({ items: {} });
		requestItemReaction(STORY);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(2);
		expect(itemReactionOf(STORY)?.likeCount).toBe(0);
	});
});
