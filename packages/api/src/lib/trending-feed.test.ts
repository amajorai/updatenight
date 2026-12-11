import { describe, expect, it } from "bun:test";
import {
	arrangeTrending,
	linkKey,
	newsScore,
	postScore,
	type Ranked,
	TRENDING_MIN_ITEMS,
	toolScore,
	trendingReady,
} from "./trending-feed.ts";

const now = new Date("2026-12-11T00:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

function row(type: Ranked<null>["type"], score: number, id: string) {
	return { key: `${type}:${id}`, payload: null, score, type };
}

describe("newsScore", () => {
	it("ranks a new story over an old one", () => {
		const fresh = { coverage: 1, hasImage: false, postedAt: hoursAgo(2) };
		const old = { coverage: 1, hasImage: false, postedAt: hoursAgo(120) };
		expect(newsScore(fresh, now)).toBeGreaterThan(newsScore(old, now));
	});

	it("lifts a story that several stories cover", () => {
		const alone = { coverage: 1, hasImage: true, postedAt: hoursAgo(10) };
		const covered = { ...alone, coverage: 4 };
		expect(newsScore(covered, now)).toBeGreaterThan(newsScore(alone, now));
	});
});

describe("toolScore", () => {
	it("is 0 for a tool nobody saw trending or opened", () => {
		expect(toolScore({}, now)).toBe(0);
	});

	it("ranks more stars and more YouTube videos higher", () => {
		const small = { seenAt: hoursAgo(5), signal: 40, videos: 0 };
		const big = { seenAt: hoursAgo(5), signal: 4000, videos: 9 };
		expect(toolScore(big, now)).toBeGreaterThan(toolScore(small, now));
	});

	it("fades a tool last seen trending long ago", () => {
		const now1 = { seenAt: hoursAgo(1), signal: 500 };
		const week = { seenAt: hoursAgo(24 * 9), signal: 500 };
		expect(toolScore(now1, now)).toBeGreaterThan(toolScore(week, now));
	});

	it("counts views this week", () => {
		expect(toolScore({ views: 40 }, now)).toBeGreaterThan(
			toolScore({ views: 2 }, now)
		);
	});
});

describe("postScore", () => {
	it("leaves out a post with no likes or replies", () => {
		expect(
			postScore({ createdAt: hoursAgo(1), likes: 0, replies: 0 }, now)
		).toBe(0);
	});

	it("ranks a busy post over a quiet one of the same age", () => {
		const quiet = { createdAt: hoursAgo(6), likes: 1, replies: 0 };
		const busy = { createdAt: hoursAgo(6), likes: 12, replies: 5 };
		expect(postScore(busy, now)).toBeGreaterThan(postScore(quiet, now));
	});
});

describe("arrangeTrending", () => {
	it("puts the best first and drops rows that scored 0", () => {
		const out = arrangeTrending(
			[row("news", 0.2, "a"), row("entry", 0.9, "b"), row("post", 0, "c")],
			10
		);
		expect(out.map((item) => item.key)).toEqual(["entry:b", "news:a"]);
	});

	it("never runs three of one kind while another kind is left", () => {
		const out = arrangeTrending(
			[
				row("news", 0.9, "1"),
				row("news", 0.8, "2"),
				row("news", 0.7, "3"),
				row("news", 0.6, "4"),
				row("entry", 0.1, "t"),
			],
			10
		);
		expect(out.map((item) => item.key)).toEqual([
			"news:1",
			"news:2",
			"entry:t",
			"news:3",
			"news:4",
		]);
	});

	it("stops at the limit", () => {
		const rows = Array.from({ length: 8 }, (_, at) =>
			row("news", 1 - at / 10, String(at))
		);
		expect(arrangeTrending(rows, 3)).toHaveLength(3);
	});
});

describe("trendingReady", () => {
	it("needs 5 ranked rows to show the tab", () => {
		expect(TRENDING_MIN_ITEMS).toBe(5);
		expect(trendingReady(0)).toBe(false);
		expect(trendingReady(4)).toBe(false);
		expect(trendingReady(5)).toBe(true);
		expect(trendingReady(120)).toBe(true);
	});

	it("does not count rows that scored 0", () => {
		const rows = [
			row("news", 0.4, "1"),
			row("entry", 0.3, "2"),
			row("post", 0, "3"),
			row("post", 0, "4"),
			row("post", 0, "5"),
		];
		expect(trendingReady(arrangeTrending(rows, 10).length)).toBe(false);
	});
});

describe("linkKey", () => {
	it("matches a repository whatever its scheme, case and ending", () => {
		expect(linkKey("https://github.com/Owner/Repo.git")).toBe(
			"github.com/owner/repo"
		);
		expect(linkKey("http://www.github.com/owner/repo/")).toBe(
			"github.com/owner/repo"
		);
		expect(linkKey("https://github.com/owner/repo?tab=readme")).toBe(
			"github.com/owner/repo"
		);
	});

	it("is null for no link", () => {
		expect(linkKey("")).toBeNull();
		expect(linkKey(undefined)).toBeNull();
	});
});
