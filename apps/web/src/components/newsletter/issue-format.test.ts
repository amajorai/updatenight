import { describe, expect, test } from "bun:test";
import type {
	IssueSummary,
	IssueTrendingPick,
} from "@updatenight/types/newsletter";
import {
	appendIssues,
	archiveHref,
	archiveKind,
	issueDateLabel,
	issueHref,
	issueLockedFor,
	pathOnSite,
	pricingLabel,
	sitePath,
	storyDateLabel,
	toolKindLabel,
	trendingSignalLabel,
	videoCountLabel,
} from "./issue-format";

function trending(overrides: Partial<IssueTrendingPick>): IssueTrendingPick {
	return {
		description: "A thing",
		name: "thing",
		signal: 0,
		url: "https://github.com/a/thing",
		videos: 0,
		...overrides,
	};
}

describe("issue dates", () => {
	test("the day of the period is shown as it is, in every time zone", () => {
		expect(
			issueDateLabel({
				periodKey: "2026-12-05",
				sentAt: "2026-12-04T22:00:00.000Z",
			})
		).toBe("5 Dec 2026");
	});

	test("a period key that is not a day falls back to the send time, then to itself", () => {
		expect(
			issueDateLabel({ periodKey: "week-49", sentAt: "2026-12-05T02:00:00Z" })
		).toBe("5 Dec 2026");
		expect(issueDateLabel({ periodKey: "week-49", sentAt: null })).toBe(
			"week-49"
		);
		expect(issueDateLabel({ periodKey: "2026-13-45", sentAt: "x" })).toBe(
			"2026-13-45"
		);
	});
});

describe("story dates", () => {
	test("the day a story was posted, or nothing for a bad time", () => {
		expect(storyDateLabel("2026-11-26T23:30:00.000Z")).toBe("26 Nov");
		expect(storyDateLabel("soon")).toBe("");
	});
});

describe("archive addresses", () => {
	test("issue and archive links", () => {
		expect(issueHref("weekly-2026-12-05")).toBe(
			"/newsletter/weekly-2026-12-05"
		);
		expect(issueHref("a b/c")).toBe("/newsletter/a%20b%2Fc");
		expect(archiveHref()).toBe("/newsletter");
		expect(archiveHref("daily")).toBe("/newsletter?kind=daily");
	});

	test("only a known kind filters the archive", () => {
		expect(archiveKind("weekly")).toBe("weekly");
		expect(archiveKind(["daily", "weekly"])).toBe("daily");
		expect(archiveKind("monthly")).toBeUndefined();
		expect(archiveKind(undefined)).toBeUndefined();
	});

	test("only a daily issue is locked, and only without the plan", () => {
		expect(issueLockedFor("daily", false)).toBe(true);
		expect(issueLockedFor("daily", true)).toBe(false);
		expect(issueLockedFor("weekly", false)).toBe(false);
	});
});

describe("sitePath", () => {
	test("keeps the path, query and fragment of a site link and drops the origin", () => {
		expect(sitePath("https://app.updatenight.com/tools/ora?x=1#top")).toBe(
			"/tools/ora?x=1#top"
		);
		expect(sitePath("http://localhost:4311/news#abc")).toBe("/news#abc");
	});

	test("anything that is not an http address is no site link", () => {
		expect(sitePath("javascript:alert(1)")).toBeNull();
		expect(sitePath("/tools/ora")).toBeNull();
		expect(sitePath("")).toBeNull();
	});
});

describe("pathOnSite", () => {
	test("a link to the site becomes a path, any other link stays outside", () => {
		const site = "https://app.updatenight.com";
		expect(pathOnSite("https://app.updatenight.com/tools/ora", site)).toBe(
			"/tools/ora"
		);
		expect(pathOnSite("https://github.com/a/b", site)).toBeNull();
		expect(pathOnSite("not a url", site)).toBeNull();
	});
});

describe("trending labels", () => {
	test("the number is named by where it was seen", () => {
		expect(trendingSignalLabel(trending({ signal: 1234 }))).toBe(
			"1,234 stars this week"
		);
		expect(trendingSignalLabel(trending({ signal: 1 }))).toBe(
			"1 star this week"
		);
		expect(
			trendingSignalLabel(
				trending({
					signal: 88,
					url: "https://news.ycombinator.com/item?id=1",
				})
			)
		).toBe("88 points on Show HN");
	});

	test("a number from an unknown place or no number shows nothing", () => {
		expect(
			trendingSignalLabel(trending({ signal: 5, url: "https://x.dev" }))
		).toBeNull();
		expect(trendingSignalLabel(trending({ signal: 0 }))).toBeNull();
		expect(
			trendingSignalLabel(trending({ signal: 5, url: "nope" }))
		).toBeNull();
	});

	test("video counts", () => {
		expect(videoCountLabel(0)).toBeNull();
		expect(videoCountLabel(1)).toBe("In 1 YouTube video");
		expect(videoCountLabel(12)).toBe("In 12 YouTube videos");
	});
});

describe("tool pick labels", () => {
	test("use the names the cards use, and leave out what says nothing", () => {
		expect(pricingLabel("open-source")).toBe("Open source");
		expect(pricingLabel("unknown")).toBeNull();
		expect(pricingLabel(undefined)).toBeNull();
		expect(pricingLabel("toString")).toBeNull();
		expect(toolKindLabel("mcp")).toBe("MCP server");
		expect(toolKindLabel("gadget")).toBe("Tool");
	});
});

describe("appendIssues", () => {
	function summary(id: string): IssueSummary {
		return {
			id,
			kind: "weekly",
			periodKey: "2026-12-05",
			preheader: "",
			sentAt: "2026-12-05T02:00:00.000Z",
			slug: `weekly-${id}`,
			status: "sent",
			subject: id,
		};
	}

	test("adds the older page after the shown one and lists an issue once", () => {
		const shown = [summary("a"), summary("b")];
		expect(
			appendIssues(shown, [summary("b"), summary("c")]).map((i) => i.id)
		).toEqual(["a", "b", "c"]);
		expect(appendIssues(shown, [])).toEqual(shown);
	});
});
