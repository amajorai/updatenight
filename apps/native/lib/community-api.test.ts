import { afterAll, describe, expect, it, mock } from "bun:test";
import type { CommunityPost } from "@updatenight/types";

const originalFetch = globalThis.fetch;

mock.module("react-native", () => ({ Platform: { OS: "android" } }));
mock.module("@better-auth/expo/client", () => ({
	getCookie: (_stored: string) => "",
}));
mock.module("@updatenight/env/native", () => ({
	env: { EXPO_PUBLIC_SERVER_URL: "https://api.example.test" },
}));
mock.module("expo-secure-store", () => ({
	getItemAsync: async () => null,
	deleteItemAsync: async () => undefined,
}));

const {
	feedRowKey,
	getFeedPage,
	getReactionPeople,
	mixFeed,
	reactionKey,
	setAllowReactions,
	setPostReaction,
} = await import("./community-api.ts");
const { savedEntries } = await import("./library-api.ts");

afterAll(() => {
	globalThis.fetch = originalFetch;
});

function post(id: string): CommunityPost {
	return {
		author: { handle: "ada", name: "Ada" },
		body: `post ${id}`,
		createdAt: "2026-12-14T00:00:00.000Z",
		id,
		likeCount: 0,
		liked: false,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		tags: [],
		target: null,
		type: "update",
	} as CommunityPost;
}

function story(id: string) {
	return {
		_id: id,
		postedAt: "2026-12-14T00:00:00.000Z",
		sourceUrl: `https://news.example/${id}`,
		summary: "",
		title: `story ${id}`,
	};
}

describe("home feed", () => {
	it("puts one story after every two posts, then the rest", () => {
		const rows = mixFeed(
			[post("p1"), post("p2"), post("p3")],
			[story("n1"), story("n2"), story("n3")],
		);
		expect(rows.map(feedRowKey)).toEqual([
			"post:p1",
			"post:p2",
			"news:n1",
			"post:p3",
			"news:n2",
			"news:n3",
		]);
	});

	it("is all stories when nobody posted", () => {
		const rows = mixFeed([], [story("n1"), story("n2")]);
		expect(rows.map(feedRowKey)).toEqual(["news:n1", "news:n2"]);
	});

	it("asks for posts, stories and the stories' likes", async () => {
		const asked: string[] = [];
		globalThis.fetch = Object.assign(
			mock(async (input: RequestInfo | URL) => {
				const url = String(input);
				asked.push(url);
				if (url.includes("/community/feed")) {
					return Response.json({ items: [], limit: 20, page: 1, total: 0 });
				}
				if (url.includes("/news")) {
					return Response.json({
						items: [story("n1")],
						limit: 10,
						page: 1,
						total: 30,
					});
				}
				return Response.json({
					items: { "news:n1": { likeCount: 2, liked: true, replyCount: 1 } },
				});
			}),
			{ preconnect: originalFetch.preconnect },
		);

		const page = await getFeedPage("trending", 1);

		expect(asked).toContain(
			"https://api.example.test/api/community/feed?sort=trending&limit=20&page=1",
		);
		expect(asked).toContain(
			"https://api.example.test/api/news?limit=10&page=1",
		);
		expect(asked[2]).toBe(
			"https://api.example.test/api/community/items/reactions?ids=news%3An1",
		);
		expect(page.hasMore).toBe(true);
		expect(page.rows.map(feedRowKey)).toEqual(["news:n1"]);
		expect(page.reactions[reactionKey("news", "n1")]).toEqual({
			likeCount: 2,
			liked: true,
			replyCount: 1,
		});
	});
});

describe("reactions of a post", () => {
	it("are sent, named and turned off at their own addresses", async () => {
		const asked: string[] = [];
		const answers = [
			{ reactions: [{ count: 1, emoji: "🔥", mine: true }] },
			{ reactions: [{ count: 1, emoji: "🔥", others: 1, people: [] }] },
			{ allow: false },
		];
		globalThis.fetch = Object.assign(
			mock(async (input: RequestInfo | URL, init?: RequestInit) => {
				asked.push(`${init?.method ?? "GET"} ${input} ${init?.body ?? ""}`);
				return Response.json(answers[asked.length - 1]);
			}),
			{ preconnect: originalFetch.preconnect },
		);

		expect(await setPostReaction("p/1", "🔥", true)).toEqual([
			{ count: 1, emoji: "🔥", mine: true },
		]);
		expect(await getReactionPeople("p1")).toEqual([
			{ count: 1, emoji: "🔥", others: 1, people: [] },
		]);
		expect(await setAllowReactions("p1", false)).toEqual({ allow: false });

		const base = "https://api.example.test/api/community";
		expect(asked).toEqual([
			`POST ${base}/feed/p%2F1/reactions {"emoji":"🔥","on":true}`,
			`GET ${base}/posts/p1/reactions `,
			`PUT ${base}/posts/p1/allow-reactions {"allow":false}`,
		]);
	});
});

describe("saved entries", () => {
	it("keeps saves whose entry is still listed, in order", () => {
		const entry = {
			_id: "e1",
			categories: [],
			kind: "tool" as const,
			name: "Bun",
			slug: "bun",
			tagline: "Fast JS runtime",
		};
		expect(
			savedEntries([
				{ _id: "s1", createdAt: "2026-12-14T00:00:00.000Z", entryId: entry },
				{ _id: "s2", createdAt: "2026-12-13T00:00:00.000Z", entryId: null },
			]),
		).toEqual([{ entry, saveId: "s1", savedAt: "2026-12-14T00:00:00.000Z" }]);
	});
});
