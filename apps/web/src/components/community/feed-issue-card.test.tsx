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

	test("shows the banner of the issue, with its words", () => {
		const html = renderToStaticMarkup(
			<FeedIssueCard
				issue={{
					...ISSUE,
					banner: {
						alt: "Weekly digest, 26 December 2026.",
						height: 630,
						url: "https://pictures.example.com/newsletter/weekly-1.jpg",
						width: 1200,
					},
				}}
			/>
		);
		expect(html).toContain('alt="Weekly digest, 26 December 2026."');
		expect(html).toContain("pictures.example.com%2Fnewsletter%2Fweekly-1.jpg");
		expect(renderToStaticMarkup(<FeedIssueCard issue={ISSUE} />)).not.toContain(
			"_next/image"
		);
	});

	test("has no empty line when the issue has no preheader", () => {
		const html = renderToStaticMarkup(
			<FeedIssueCard issue={{ ...ISSUE, preheader: "" }} />
		);
		expect(html).not.toContain("line-clamp-2");
	});
});
