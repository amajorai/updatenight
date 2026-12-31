import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { CommunityPost } from "@updatenight/types";
import { changeEachPost, changePosts, withReactionsOf } from "./post-cache";

function post(id: string, over: Partial<CommunityPost> = {}): CommunityPost {
	return {
		author: { handle: "ada", name: "Ada" },
		body: id,
		createdAt: "2026-12-14T00:00:00.000Z",
		id,
		likeCount: 1,
		liked: false,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		tags: [],
		target: null,
		type: "discussion",
		...over,
	};
}

const like = (id: string) => (one: CommunityPost) =>
	one.id === id ? { ...one, liked: true, likeCount: 2 } : one;

describe("changing a post in the answers of the API", () => {
	it("finds it in a feed, a thread and its replies", () => {
		const feed = {
			pageParams: [1],
			pages: [{ page: 1, rows: [{ kind: "post", post: post("a") }] }],
		};
		expect(changeEachPost(feed, like("a"))).toEqual({
			pageParams: [1],
			pages: [
				{
					page: 1,
					rows: [
						{ kind: "post", post: post("a", { liked: true, likeCount: 2 }) },
					],
				},
			],
		});
		const thread = {
			ancestors: [post("a")],
			post: post("b"),
			replies: {
				items: [{ moreReplies: 0, post: post("c"), preview: [post("d")] }],
			},
		};
		for (const id of ["a", "b", "c", "d"]) {
			const next = JSON.stringify(changeEachPost(thread, like(id)));
			expect(next.match(/"liked":true/g)).toHaveLength(1);
		}
	});

	it("keeps everything else the same object", () => {
		const rows = [{ post: post("a") }, { post: post("b") }];
		const next = changeEachPost(rows, like("b")) as typeof rows;
		expect(next).not.toBe(rows);
		expect(next[0]).toBe(rows[0]);
		expect(changeEachPost(rows, like("none"))).toBe(rows);
	});
});

describe("changing a post on every screen", () => {
	it("leaves other answers alone and does not make an old one new", () => {
		const client = new QueryClient();
		client.setQueryData(["feed", "recent"], [post("a")], { updatedAt: 5 });
		client.setQueryData(["saved"], [post("a")], { updatedAt: 5 });
		changePosts(client, like("a"));
		expect(client.getQueryData(["feed", "recent"])).toEqual([
			post("a", { liked: true, likeCount: 2 }),
		]);
		expect(client.getQueryState(["feed", "recent"])?.dataUpdatedAt).toBe(5);
		expect(client.getQueryData(["saved"])).toEqual([post("a")]);
	});

	it("still holds when an older answer comes in after it", async () => {
		const client = new QueryClient();
		client.setQueryData(["feed", "recent"], [post("a")]);
		let answer: (posts: CommunityPost[]) => void = () => undefined;
		const asked = client.fetchQuery({
			queryFn: () =>
				new Promise<CommunityPost[]>((resolve) => {
					answer = resolve;
				}),
			queryKey: ["feed", "recent"],
			staleTime: 0,
		});
		await Bun.sleep(0);
		changePosts(client, like("a"));
		answer([post("a"), post("b")]);
		await asked;
		await Bun.sleep(5);
		expect(client.getQueryData(["feed", "recent"])).toEqual([
			post("a", { liked: true, likeCount: 2 }),
			post("b"),
		]);
		client.clear();
	});
});

describe("the author's switch", () => {
	const chips = [{ count: 1, emoji: "🔥", mine: false }];
	const first = post("a", { reactions: chips });
	const reply = post("b", { reactions: chips, rootId: "a", type: "reply" });

	it("off takes the reactions from the whole thread, and no other", () => {
		expect("reactions" in withReactionsOf(first, "a", null)).toBe(false);
		expect("reactions" in withReactionsOf(reply, "a", null)).toBe(false);
		expect(withReactionsOf(reply, "z", null)).toBe(reply);
	});

	it("on brings back those of the first post", () => {
		expect(withReactionsOf(post("a"), "a", chips).reactions).toEqual(chips);
		expect(withReactionsOf(reply, "a", [])).toBe(reply);
	});
});
