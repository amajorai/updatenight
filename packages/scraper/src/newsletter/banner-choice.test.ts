import { describe, expect, it } from "bun:test";
import { bannerChoice, hasBanner, MAX_LOGO_TRIES } from "./banner-choice.ts";
import { weeklyContentFixture } from "./select-fixtures.ts";

const WEEK = "2026-12-05";

function weekly(change?: (content: ReturnType<typeof base>) => void) {
	const content = base();
	change?.(content);
	return { content, kind: "weekly" as const, periodKey: WEEK };
}

const base = weeklyContentFixture;

describe("bannerChoice", () => {
	it("takes the top story, its picture and the day of the issue", () => {
		const issue = weekly();
		const [top] = issue.content.news;
		const choice = bannerChoice(issue);
		expect(choice.headline).toBe(top?.title ?? "");
		expect(choice.lead).toBe(top?.image);
		expect(choice.date).toBe("5 December 2026");
		expect(choice.label).toBe("Weekly digest");
	});

	it("never takes the picture of another story for the top one", () => {
		const issue = weekly(({ news }) => {
			const [top] = news;
			if (top) {
				top.image = undefined;
			}
		});
		expect(bannerChoice(issue).lead).toBeUndefined();
	});

	it("uses the subject when no story is in the issue", () => {
		const issue = weekly((content) => {
			content.news = [];
		});
		const choice = bannerChoice(issue);
		expect(choice.headline).toBe(issue.content.subject);
		expect(choice.lead).toBeUndefined();
	});

	it("leaves out pictures that are not on https", () => {
		const issue = weekly(({ news, tools }) => {
			for (const pick of [...news, ...tools]) {
				pick.image = "http://pictures.example.com/1.png";
			}
		});
		const choice = bannerChoice(issue);
		expect(choice.lead).toBeUndefined();
		expect(choice.seconds).toEqual([]);
	});

	it("asks for the logo of the entry before the picture of its owner", () => {
		const issue = weekly(({ tools }) => {
			const [first] = tools;
			if (first) {
				first.image = "https://opengraph.githubassets.com/1/example/inkline";
			}
		});
		const [first] = issue.content.tools;
		const logo = "https://logos.example.com/inkline.png";
		const { logos, seconds } = bannerChoice(
			issue,
			new Map([[first?.entryId ?? "", [logo]]])
		);
		expect(logos[0]?.name).toBe(first?.name ?? "");
		expect(logos[0]?.from[0]).toBe(logo);
		expect(logos[0]?.from[1]).toContain("https://github.com/example.png");
		expect(logos.length).toBeLessThanOrEqual(MAX_LOGO_TRIES);
		// GitHub draws the same card for every repository: no picture of a tool.
		expect(seconds).not.toContain(first?.image);
	});

	it("says in words what the picture shows", () => {
		const issue = weekly();
		const { alt } = bannerChoice(issue);
		expect(alt).toStartWith("Weekly digest, 5 December 2026. Top story: ");
		expect(alt).toContain(issue.content.news[0]?.title ?? "");
		expect(alt).toContain("Top tools: ");
		expect(alt).toContain(issue.content.tools[0]?.name ?? "");
	});

	it("does not name the tools of a daily issue, which are for members", () => {
		const issue = { ...weekly(), kind: "daily" as const };
		const { alt } = bannerChoice(issue);
		expect(alt).toStartWith("Daily digest, 5 December 2026. Top story: ");
		expect(alt).not.toContain("Top tools");
	});

	it("gives neighbours another number, by the week and by the day", () => {
		const turn = (kind: "daily" | "weekly", periodKey: string) =>
			bannerChoice({ content: base(), kind, periodKey }).turn;
		expect(turn("weekly", "2026-12-12") - turn("weekly", WEEK)).toBe(1);
		expect(turn("daily", "2026-12-06") - turn("daily", WEEK)).toBe(1);
	});

	it("refuses a day it cannot read", () => {
		expect(() => bannerChoice({ ...weekly(), periodKey: "soon" })).toThrow(
			"not a day"
		);
	});
});

describe("hasBanner", () => {
	it("leaves For You out: that one differs for each member", () => {
		expect(hasBanner("weekly")).toBe(true);
		expect(hasBanner("daily")).toBe(true);
		expect(hasBanner("for-you")).toBe(false);
	});
});
