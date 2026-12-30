import { describe, expect, test } from "bun:test";
import type { CommunityPost } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import { feedView } from "./feed-view";
import { firstPage } from "./use-feed-return";

const POSTS = [{ id: "p1" }, { id: "p2" }] as CommunityPost[];
const NEWS = [{ _id: "n1" }, { _id: "n2" }] as NewsStory[];

const view = (
	posts: CommunityPost[] | null,
	news: NewsStory[] | null,
	above: Parameters<typeof feedView>[0]["above"] = null
) =>
	feedView({
		above,
		news: firstPage(news, 10),
		posts: firstPage(posts, 10),
		status: "idle",
	});

describe("what the feed shows", () => {
	test("a feed that could not load can be tried again, and is not empty", () => {
		expect(view(null, null)).toMatchObject({
			done: false,
			empty: false,
			footStatus: "error",
			nothing: true,
		});
		expect(view(null, NEWS)).toMatchObject({
			footStatus: "error",
			nothing: false,
		});
	});

	test("a feed without posts and stories is empty", () => {
		expect(view([], [])).toMatchObject({
			done: true,
			empty: true,
			footStatus: "idle",
		});
	});

	test("leaves out what For you shows over it", () => {
		const { feedNews, feedPosts } = view(POSTS, NEWS, {
			posts: new Set(["p1"]),
			stories: new Set(["n2"]),
		});
		expect(feedPosts.map((post) => post.id)).toEqual(["p2"]);
		expect(feedNews.map((story) => story._id)).toEqual(["n1"]);
	});
});
