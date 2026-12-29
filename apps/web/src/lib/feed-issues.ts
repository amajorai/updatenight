import type { IssueSummary } from "@updatenight/types/newsletter";
import { issuesPath, readIssuePage } from "./newsletter";

/**
 * Where the home feed reads the newsletter issues. Only the weekly digest: a
 * daily issue opens for paid plans alone, and a row everybody sees must lead
 * to something everybody can read. While the newsletter is not public the API
 * answers 404, and the feed has no issues.
 */
export const FEED_ISSUES_PATH = `/api/newsletter${issuesPath({ kind: "weekly", limit: 4 })}`;

/** An issue stays in the feed this long; older ones are in the archive. */
const FEED_ISSUE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The issues of an API answer that were sent lately, newest first. */
export function feedIssues(answer: unknown, now: number): IssueSummary[] {
	const since = now - FEED_ISSUE_DAYS * DAY_MS;
	return (readIssuePage(answer)?.issues ?? []).filter(
		(issue) => issue.status === "sent" && Date.parse(issue.sentAt ?? "") > since
	);
}
