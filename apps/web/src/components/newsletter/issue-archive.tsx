"use client";

import type {
	IssueSummary,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { useState } from "react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { listIssues } from "@/src/lib/newsletter";
import { appendIssues } from "./issue-format";
import { IssueRow } from "./issue-row";

type MoreState = "idle" | "loading" | "failed";

/**
 * The sent issues, newest first, with "Load more" while there are older
 * ones. The first page comes from the server render; a new filter is a new
 * page, so the list starts again from its props.
 */
export function IssueArchive({
	dailyAvailable,
	initialIssues,
	initialNextBefore,
	kind,
}: {
	dailyAvailable: boolean;
	initialIssues: IssueSummary[];
	initialNextBefore: string | null;
	kind: NewsletterKind | undefined;
}) {
	const [issues, setIssues] = useState(initialIssues);
	const [nextBefore, setNextBefore] = useState(initialNextBefore);
	const [more, setMore] = useState<MoreState>("idle");

	async function loadMore() {
		if (!nextBefore) {
			return;
		}
		setMore("loading");
		const result = await listIssues({ kind, before: nextBefore });
		if (!result.ok) {
			setMore("failed");
			return;
		}
		setIssues(appendIssues(issues, result.data.issues));
		setNextBefore(result.data.nextBefore);
		setMore("idle");
	}

	return (
		<>
			<ol aria-label="Past issues">
				{issues.map((issue) => (
					<IssueRow
						dailyAvailable={dailyAvailable}
						issue={issue}
						key={issue.id}
					/>
				))}
			</ol>
			{nextBefore && (
				<div className="mt-8 flex flex-col items-center gap-3">
					<button
						className={SECONDARY_ACTION}
						disabled={more === "loading"}
						onClick={loadMore}
						type="button"
					>
						{more === "loading" ? "Loading" : "Load more"}
					</button>
					{more === "failed" && (
						<p className="text-destructive text-sm" role="alert">
							Older issues could not be loaded. Try again in a moment.
						</p>
					)}
				</div>
			)}
		</>
	);
}
