import { expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";

// The ranked list is kept for minutes, but a post that was hidden, deleted
// or made private leaves Trending with the next read.
const IDS = [1, 2, 3, 4].map((nr) => `66db0000000000000000cc0${nr}`);

const posts: Doc[] = IDS.map((id) => ({
	_id: id,
	authorHandle: "ada",
	authorName: "Ada",
	body: "My launch",
	createdAt: new Date(),
	deletedAt: null,
	likedBy: ["ben"],
	ownerPublic: true,
	replyCount: 0,
	status: "published",
	tags: [],
	type: "launch",
}));

mock.module("@updatenight/db", () => ({
	CommunityPost: memoryModel(posts),
	Entry: memoryModel([]),
	News: memoryModel([]),
	TrendingCandidate: memoryModel([]),
	View: memoryModel([]),
}));

const { trendingPage } = await import("./trending-feed.ts");

async function shown() {
	const { items, ranked } = await trendingPage({ limit: 20, page: 1 });
	expect(ranked).toBe(items.length);
	return items
		.flatMap((item) => (item.kind === "post" ? [item.post.id] : []))
		.sort();
}

it("drops a post at once when it is hidden, deleted or made private", async () => {
	expect(await shown()).toEqual(IDS);
	Object.assign(posts[0] as Doc, { status: "hidden" });
	Object.assign(posts[1] as Doc, { deletedAt: new Date() });
	Object.assign(posts[2] as Doc, { ownerPublic: false });
	expect(await shown()).toEqual(IDS.slice(3));
});
