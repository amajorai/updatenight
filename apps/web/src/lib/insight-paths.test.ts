import { describe, expect, it } from "bun:test";
import {
	DEFAULT_LIST_FILTER,
	insightPostPath,
	insightPostsApiPath,
	insightRangeOf,
	insightsApiPath,
	insightsFromStats,
	listFilterOf,
	staffInsightsPath,
	typedHandle,
} from "./insight-paths";

describe("the addresses of Insights", () => {
	it("reads the range, 30 days without one", () => {
		expect(insightRangeOf("7")).toBe("7");
		expect(insightRangeOf(["all", "7"])).toBe("all");
		expect(insightRangeOf("8")).toBe("30");
		expect(insightRangeOf(undefined)).toBe("30");
	});

	it("keeps the range of the old stats address", () => {
		expect(insightsFromStats("90")).toBe("/insights?range=90");
		expect(insightsFromStats(undefined)).toBe("/insights");
		expect(insightsFromStats("//example.com")).toBe("/insights");
	});

	it("asks for the own numbers, and by handle for staff alone", () => {
		expect(insightsApiPath("7", "Europe/Berlin")).toBe(
			"/api/account-insights?range=7&tz=Europe%2FBerlin"
		);
		expect(insightsApiPath("all", undefined, "a/b")).toBe(
			"/api/account-insights/staff/a%2Fb?range=all"
		);
		expect(insightPostPath("a/b")).toBe("/insights/posts/a%2Fb");
	});
});

describe("the staff address", () => {
	it("reads a handle as typed or as the address holds it", () => {
		expect(typedHandle(" @Ada ")).toBe("ada");
		expect(typedHandle("%40ada")).toBe("ada");
		expect(typedHandle("100%")).toBe("100%");
		expect(typedHandle(undefined)).toBe("");
		expect(staffInsightsPath("a/b")).toBe("/admin/insights/a%2Fb");
	});
});

describe("the post list", () => {
	it("restores a saved choice and ignores a broken one", () => {
		expect(listFilterOf('{"sort":"views","type":"replies"}')).toEqual({
			sort: "views",
			type: "replies",
		});
		for (const saved of [null, "", "{", "null", "7", '{"sort":"x"}']) {
			expect(listFilterOf(saved)).toEqual(DEFAULT_LIST_FILTER);
		}
	});

	it("puts the search in the address as text", () => {
		expect(insightPostsApiPath(DEFAULT_LIST_FILTER, "a&b=c", 2)).toBe(
			"/api/account-insights/posts?page=2&sort=latest&type=posts&q=a%26b%3Dc"
		);
	});
});
