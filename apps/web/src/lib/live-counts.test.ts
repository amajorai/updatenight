import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

let answer: () => Promise<unknown> = async () => ({ items: {} });
const apiGet = mock((_path: string) => answer());
mock.module("@/src/lib/api", () => ({ apiGet }));

const {
	itemReactionOf,
	resetItemReactions,
	setItemReaction,
	syncItemReaction,
} = await import("./item-reactions.ts");
const {
	forgetLiveState,
	postLikes,
	postReplyCounts,
	reactionCounts,
	showReactions,
} = await import("./live-state.ts");
const { applyLiveCounts, resetLiveCounts, rowHidden, rowShown } = await import(
	"./live-counts.ts"
);

const POST = "66db00000000000000000001";
const STORY = "news:66db00000000000000000101";
const LATER = 20_000;

/** Past the moment rows that come on screen together share one request. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const askedFor = (call: number) =>
	decodeURIComponent(apiGet.mock.calls[call]?.[0] ?? "");

beforeEach(() => {
	resetLiveCounts();
	resetItemReactions();
	forgetLiveState();
	apiGet.mockClear();
	answer = async () => ({ items: {} });
});

afterEach(resetLiveCounts);

describe("asking for the counts on screen", () => {
	it("asks once for all the rows that come on screen together", async () => {
		answer = async () => ({
			items: { [`post:${POST}`]: { likeCount: 7, replyCount: 2 } },
		});
		rowShown(`post:${POST}`);
		rowShown(STORY);
		rowShown(`post:${POST}`);
		await settle();

		expect(apiGet).toHaveBeenCalledTimes(1);
		expect(askedFor(0)).toBe(
			`/api/community/live-counts?ids=post:${POST},${STORY}`
		);
		expect(postLikes.get(POST)).toEqual({ likeCount: 7 });
		expect(postReplyCounts.get(POST)).toBe(2);
	});

	it("does not ask about a row that left again, or that was just asked about", async () => {
		rowShown(STORY);
		rowHidden(STORY);
		await settle();
		expect(apiGet).not.toHaveBeenCalled();

		rowShown(STORY);
		await settle();
		rowHidden(STORY);
		rowShown(STORY);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	it("waits longer after a failed request, also when more rows come on screen", async () => {
		answer = () => Promise.reject(new Error("busy"));
		rowShown(STORY);
		await settle();
		rowShown(`post:${POST}`);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(1);
	});
});

describe("putting live counts in place", () => {
	it("keeps the viewer's own like and never counts it twice", () => {
		postLikes.set(POST, { liked: true, likeCount: 8 });
		const now = Date.now();
		// Asked before the like, or right after it: may not have it yet.
		applyLiveCounts({ [`post:${POST}`]: { likeCount: 7, replyCount: 0 } }, now);
		expect(postLikes.get(POST)).toEqual({ liked: true, likeCount: 8 });
		// Later the server's number holds the like already.
		applyLiveCounts(
			{ [`post:${POST}`]: { likeCount: 9, replyCount: 0 } },
			now + LATER
		);
		expect(postLikes.get(POST)).toEqual({ liked: true, likeCount: 9 });
	});

	it("keeps the viewer's own reply until the server has it", () => {
		postReplyCounts.set(POST, 4);
		const now = Date.now();
		applyLiveCounts({ [`post:${POST}`]: { likeCount: 0, replyCount: 3 } }, now);
		expect(postReplyCounts.get(POST)).toBe(4);
		applyLiveCounts(
			{ [`post:${POST}`]: { likeCount: 0, replyCount: 5 } },
			now + LATER
		);
		expect(postReplyCounts.get(POST)).toBe(5);
	});

	it("shows the reactions of others, and waits after the viewer's own", () => {
		const fires = (count: number) => ({
			[`post:${POST}`]: {
				likeCount: 0,
				reactions: [{ count, emoji: "🔥" }],
				replyCount: 0,
			},
		});
		const now = Date.now();
		applyLiveCounts(fires(1), now);
		expect(reactionCounts.get(POST)).toEqual([{ count: 1, emoji: "🔥" }]);

		// An answer from before the press would take it away again.
		showReactions(POST, [{ count: 2, emoji: "🔥", mine: true }]);
		applyLiveCounts(fires(1), now);
		expect(reactionCounts.get(POST)).toBeNull();
		applyLiveCounts(fires(3), now + LATER);
		expect(reactionCounts.get(POST)).toEqual([{ count: 3, emoji: "🔥" }]);
	});

	it("leaves the reactions alone while the author has them off", () => {
		applyLiveCounts(
			{ [`post:${POST}`]: { likeCount: 1, replyCount: 0 } },
			Date.now()
		);
		expect(reactionCounts.get(POST)).toBeUndefined();
	});

	it("tells nobody when a count did not change", () => {
		const counts = { [`post:${POST}`]: { likeCount: 7, replyCount: 2 } };
		applyLiveCounts(counts, Date.now());
		const heard = mock(() => undefined);
		const stop = postLikes.subscribe(heard);
		applyLiveCounts(counts, Date.now());
		stop();
		expect(heard).not.toHaveBeenCalled();
	});

	it("updates a story after its first counts are in, and keeps its like", () => {
		const counts = { [STORY]: { likeCount: 6, replyCount: 1 } };
		applyLiveCounts(counts, Date.now());
		expect(itemReactionOf(STORY)).toBeUndefined();

		syncItemReaction(STORY, { liked: true, likeCount: 5, replyCount: 0 });
		applyLiveCounts(counts, Date.now());
		expect(itemReactionOf(STORY)).toMatchObject({ liked: true, likeCount: 6 });
		expect(postReplyCounts.get(STORY)).toBe(1);

		setItemReaction(STORY, { liked: false, likeCount: 5, replyCount: 0 });
		applyLiveCounts(counts, Date.now());
		expect(itemReactionOf(STORY)?.likeCount).toBe(5);
	});
});
