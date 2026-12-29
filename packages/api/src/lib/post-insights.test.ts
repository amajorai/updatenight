import { describe, expect, it } from "bun:test";
import {
	ACTIVITY_PAGE_SIZE,
	type InsightsPost,
	insightsOf,
	type LikerProfile,
	likersPage,
	NO_COUNTS,
	type PostCounts,
} from "./post-insights.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-30T12:00:00Z");

const post = (ageMs: number): InsightsPost => ({
	_id: "p1",
	authorId: "ada-user",
	createdAt: new Date(NOW - ageMs),
	type: "discussion",
	uniqueViewCount: 4,
	viewCount: 6,
});

const counts = (views: number, more: Partial<PostCounts> = {}): PostCounts => ({
	...NO_COUNTS,
	hasVisits: true,
	viewers: views,
	views: new Map([[0, views]]),
	...more,
});

const own = counts(6, { follows: 3, profileVisits: 1, viewers: 4 });

describe("insightsOf", () => {
	it("sets a post against the middle of the earlier ones", () => {
		const result = insightsOf({
			countedFrom: NOW - 30 * DAY,
			earlier: [counts(1), counts(2, { profileVisits: 1 }), counts(40)],
			now: NOW,
			own,
			post: post(2 * HOUR),
		});
		expect(result.metrics).toEqual({
			follows: { compare: "higher", typical: 0, value: 3 },
			profileVisits: { compare: "typical", typical: 0, value: 1 },
			viewers: { compare: "higher", typical: 2, value: 4 },
			views: { compare: "higher", typical: 2, value: 6 },
		});
		expect(result.typicalOf).toBe(3);
		expect(result.series.at(-1)).toEqual({ hour: 2, post: 6, typical: 2 });
	});

	it("compares nothing before there are three earlier posts", () => {
		const result = insightsOf({
			countedFrom: NOW - 30 * DAY,
			earlier: [counts(1), counts(2)],
			now: NOW,
			own,
			post: post(2 * HOUR),
		});
		expect(result.metrics.views).toEqual({
			compare: null,
			typical: null,
			value: 6,
		});
		expect(result.typicalOf).toBe(0);
	});

	it("leaves posts from before visits were counted out of those numbers", () => {
		const old = { hasVisits: false };
		const result = insightsOf({
			countedFrom: NOW - 30 * DAY,
			earlier: [counts(1), counts(2, old), counts(3, old)],
			now: NOW,
			own,
			post: post(2 * HOUR),
		});
		expect(result.metrics.views.typical).toBe(2);
		expect(result.metrics.follows.compare).toBeNull();
		expect(result.metrics.profileVisits.compare).toBeNull();
	});

	it("keeps the total of a post from before counting, with no comparison", () => {
		const earlier = [counts(1), counts(2), counts(3)];
		const before = insightsOf({
			countedFrom: NOW - 2 * HOUR,
			earlier,
			now: NOW,
			own,
			post: post(4 * HOUR),
		});
		expect(before.metrics.views).toEqual({
			compare: null,
			typical: null,
			value: 6,
		});
		expect(before.series[0]?.post).toBeNull();
		expect(before.series.at(-1)?.post).toBe(6);
		const old = insightsOf({
			countedFrom: NOW - 90 * DAY,
			earlier,
			now: NOW,
			own,
			post: post(91 * DAY),
		});
		expect(old.metrics.views.value).toBe(6);
		expect(old.metrics.views.compare).toBeNull();
		expect(old.series).toEqual([]);
	});
});

describe("likersPage", () => {
	const profile = (userId: string): LikerProfile => ({
		displayName: userId,
		handle: userId,
		userId,
	});

	it("names public profiles only, newest like first, and counts the rest", () => {
		expect(
			likersPage(
				["ada", "private", "grace", "no-profile"],
				[profile("ada"), profile("grace")],
				1
			)
		).toEqual({
			hidden: 2,
			likers: [profile("grace"), profile("ada")],
			likes: 4,
			total: 2,
		});
	});

	it("gives a page at a time", () => {
		const ids = Array.from({ length: 35 }, (_, index) => `user${index}`);
		const profiles = ids.map(profile);
		expect(likersPage(ids, profiles, 1).likers).toHaveLength(
			ACTIVITY_PAGE_SIZE
		);
		const second = likersPage(ids, profiles, 2);
		expect(second.likers.map((liker) => liker.userId)).toEqual([
			"user4",
			"user3",
			"user2",
			"user1",
			"user0",
		]);
		expect(second.total).toBe(35);
	});
});
