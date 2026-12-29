import { describe, expect, test } from "bun:test";
import type { IssueSummary } from "@updatenight/types/newsletter";
import { renderToStaticMarkup } from "react-dom/server";
import { FeedIssueCard } from "./feed-issue-card";

const ISSUE: IssueSummary = {
	id: "i1",
	kind: "weekly",
	periodKey: "2026-12-26",
	preheader: "Three tools and a story",
	sentAt: "2026-12-26T02:04:16.293Z",
	slug: "weekly-2026-12-26",
	status: "sent",
	subject: "The week in short",
};

describe("a newsletter issue in the feed", () => {
	test("says what it is and opens the issue", () => {
		const html = renderToStaticMarkup(<FeedIssueCard issue={ISSUE} />);
		expect(html).toContain('href="/newsletter/weekly-2026-12-26"');
		expect(html).toContain("The week in short");
		expect(html).toContain("Three tools and a story");
		expect(html).toContain("Weekly digest");
	});

	test("has no empty line when the issue has no preheader", () => {
		const html = renderToStaticMarkup(
			<FeedIssueCard issue={{ ...ISSUE, preheader: "" }} />
		);
		expect(html).not.toContain("line-clamp-2");
	});
});
