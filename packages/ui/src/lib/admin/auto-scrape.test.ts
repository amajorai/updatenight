import { describe, expect, test } from "bun:test";
import { type AutoScrapeRun, runSummary } from "./auto-scrape";

const RUN: AutoScrapeRun = {
	errors: [],
	extractedCount: 0,
	feedErrors: [],
	id: "job1",
	status: "done",
};

describe("runSummary", () => {
	test("says how many articles were written, refused and failed", () => {
		expect(
			runSummary({
				...RUN,
				articlesFailed: 0,
				articlesRefused: 2,
				articlesWritten: 1,
				newsWritten: 5,
			})
		).toBe("5 news written · articles: 1 written, 2 refused, 0 failed");
	});

	test("says nothing about articles when none were asked for", () => {
		expect(runSummary({ ...RUN, stories: 3 })).toBe("3 new stories");
		expect(runSummary(RUN)).toBe("Starting");
	});
});
