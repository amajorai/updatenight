// The admin's issue report counts the emails left out after a first try with
// no answer, and says why when there are any.
import { describe, expect, it } from "bun:test";
import {
	EMPTY_ISSUE_STATS,
	UNANSWERED_LEFT_OUT_REASON,
} from "@updatenight/types/newsletter";
import { renderToStaticMarkup } from "react-dom/server";
import { IssueNumbers } from "./issue-numbers";

function textOf(markup: string): string {
	return markup
		.replace(/<[^>]+>/g, " ")
		.replace(/&#x27;/g, "'")
		.replace(/\s+/g, " ")
		.trim();
}

describe("the issue report", () => {
	it("counts the left out emails and gives their reason", () => {
		const text = textOf(
			renderToStaticMarkup(
				<IssueNumbers
					stats={{ ...EMPTY_ISSUE_STATS, recipients: 5, sent: 3, leftOut: 2 }}
				/>
			)
		);
		expect(text).toContain("Left out after no answer 2");
		expect(text).toContain(`${UNANSWERED_LEFT_OUT_REASON}.`);
	});

	it("shows a zero count and no reason when none was left out", () => {
		const text = textOf(
			renderToStaticMarkup(
				<IssueNumbers
					stats={{ ...EMPTY_ISSUE_STATS, recipients: 5, sent: 5 }}
				/>
			)
		);
		expect(text).toContain("Left out after no answer 0");
		expect(text).not.toContain(UNANSWERED_LEFT_OUT_REASON);
	});
});
