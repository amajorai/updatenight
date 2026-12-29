import { describe, expect, test } from "bun:test";
import { FEED_ISSUES_PATH, feedIssues } from "./feed-issues";

const NOW = Date.parse("2026-12-30T00:00:00.000Z");

const issue = (id: string, sentAt: string | null, status = "sent") => ({
	id,
	kind: "weekly",
	periodKey: "2026-12-26",
	preheader: "",
	sentAt,
	slug: `weekly-${id}`,
	status,
	subject: "Subject",
});

describe("the newsletter issues of the feed", () => {
	test("asks for the weekly digest only, which everybody can read", () => {
		expect(FEED_ISSUES_PATH).toStartWith("/api/newsletter/issues?");
		expect(FEED_ISSUES_PATH).toContain("kind=weekly");
	});

	test("keeps the ones sent in the last two weeks, in their order", () => {
		const answer = {
			issues: [
				issue("a", "2026-12-26T02:00:00.000Z"),
				issue("b", "2026-12-19T20:00:00.000Z"),
				issue("c", "2026-12-12T02:00:00.000Z"),
			],
			nextBefore: null,
		};
		expect(feedIssues(answer, NOW).map((item) => item.id)).toEqual(["a", "b"]);
	});

	test("leaves out an issue that was not sent", () => {
		const answer = {
			issues: [
				issue("a", null),
				issue("b", "2026-12-26T02:00:00.000Z", "draft"),
			],
			nextBefore: null,
		};
		expect(feedIssues(answer, NOW)).toEqual([]);
	});

	test("has none when the newsletter does not answer", () => {
		expect(feedIssues(null, NOW)).toEqual([]);
		expect(feedIssues({ error: "Not found" }, NOW)).toEqual([]);
	});
});
