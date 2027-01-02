import { describe, expect, it } from "bun:test";
import {
	FOLLOWED_EVENT,
	followApiPath,
	followDailyPath,
	followersLabel,
	followersPath,
	followingLabel,
	followingPath,
	followNewsFor,
	followPagePath,
	followStatsPath,
	hiddenFollowersNote,
	listPageOf,
	listPages,
	movedListPath,
	optimisticFollow,
	postStatsPath,
	statsDaysOf,
	statsRangeHref,
} from "./follows";

const STATE = { followed: false, followers: 4, following: 2, own: false };

describe("a follow saved away from its button", () => {
	it("reaches the buttons of that target only", () => {
		const event = new CustomEvent(FOLLOWED_EVENT, {
			detail: { path: followApiPath("publisher", "acme"), state: STATE },
		});
		expect(followNewsFor(event, "/api/follows/publisher/acme")).toEqual(STATE);
		expect(followNewsFor(event, "/api/follows/person/acme")).toBeNull();
		expect(
			followNewsFor(new Event(FOLLOWED_EVENT), "/api/follows/person/acme")
		).toBeNull();
	});
});

describe("follow paths", () => {
	it("points at the person or publisher pages", () => {
		expect(followersPath("person", "ada")).toBe("/people/ada/followers");
		expect(followersPath("publisher", "acme")).toBe(
			"/publishers/acme/followers"
		);
		expect(followingPath("ada")).toBe("/people/ada/following");
		expect(followApiPath("publisher", "a b")).toBe(
			"/api/follows/publisher/a%20b"
		);
	});

	it("points at the page of a topic", () => {
		expect(followPagePath("tag", "ai-agents")).toBe("/tags/ai-agents");
		expect(followPagePath("category", "developer-tools")).toBe(
			"/tools/category/developer-tools"
		);
		expect(followDailyPath("tag", "ai-agents")).toBe(
			"/api/follows/tag/ai-agents/daily"
		);
	});

	it("sends a person to their own stats and a publisher to its stats", () => {
		expect(followStatsPath("person", "ada")).toBe("/portfolio/stats");
		expect(followStatsPath("publisher", "acme")).toBe("/publishers/acme/stats");
	});

	it("puts a post's stats under the post", () => {
		expect(postStatsPath("abc123")).toBe("/posts/abc123/stats");
	});

	it("keeps the range in the address, 30 days as the plain one", () => {
		expect(statsRangeHref("/portfolio/stats", 30)).toBe("/portfolio/stats");
		expect(statsRangeHref("/posts/a/stats", 7)).toBe("/posts/a/stats?days=7");
	});
});

describe("a list asked for by an earlier handle", () => {
	it("goes on to the same page under the handle of today", () => {
		expect(movedListPath("Ada", "ada-builds", "followers", 1)).toBe(
			"/people/ada-builds/followers"
		);
		expect(movedListPath("ada", "ada-builds", "following", 3)).toBe(
			"/people/ada-builds/following?page=3"
		);
	});

	it("stays when the handle is right or the API does not name it", () => {
		expect(movedListPath("Ada", "ada", "followers", 2)).toBeNull();
		expect(movedListPath("ada", undefined, "followers", 2)).toBeNull();
	});
});

describe("labels", () => {
	it("counts followers and following", () => {
		expect(followersLabel(1)).toBe("1 follower");
		expect(followersLabel(1204)).toBe("1,204 followers");
		expect(followersLabel(0)).toBe("0 followers");
		expect(followingLabel(12)).toBe("12 following");
	});

	it("notes followers without a public profile", () => {
		expect(hiddenFollowersNote(0)).toBeNull();
		expect(hiddenFollowersNote(1)).toBe(
			"1 more follower has no public profile."
		);
		expect(hiddenFollowersNote(3)).toBe(
			"3 more followers have no public profile."
		);
	});
});

describe("optimisticFollow", () => {
	it("follows and stops following with the count moved by one", () => {
		const on = optimisticFollow(STATE, true);
		expect(on).toEqual({ ...STATE, followed: true, followers: 5 });
		expect(optimisticFollow(on, false)).toEqual(STATE);
	});

	it("changes nothing when the state is already so", () => {
		expect(optimisticFollow(STATE, false)).toBe(STATE);
	});

	it("drops the daily summary of a topic with the follow", () => {
		const on = { ...STATE, daily: true, followed: true };
		expect(optimisticFollow(on, false)).not.toHaveProperty("daily");
	});

	it("never counts below zero", () => {
		const odd = { ...STATE, followed: true, followers: 0 };
		expect(optimisticFollow(odd, false).followers).toBe(0);
	});
});

describe("query parsing", () => {
	it("reads the page of a list", () => {
		expect(listPageOf("2")).toBe(2);
		expect(listPageOf(["3", "4"])).toBe(3);
		expect(listPageOf("0")).toBe(1);
		expect(listPageOf("x")).toBe(1);
		expect(listPageOf(undefined)).toBe(1);
	});

	it("counts the pages of a list", () => {
		const list = { hidden: 0, items: [], limit: 30, name: "Ada", page: 1 };
		expect(listPages({ ...list, total: 0 })).toBe(1);
		expect(listPages({ ...list, total: 30 })).toBe(1);
		expect(listPages({ ...list, total: 31 })).toBe(2);
	});

	it("reads the range of a stats page", () => {
		expect(statsDaysOf("7")).toBe(7);
		expect(statsDaysOf("90")).toBe(90);
		expect(statsDaysOf("31")).toBe(30);
		expect(statsDaysOf(undefined)).toBe(30);
	});
});
