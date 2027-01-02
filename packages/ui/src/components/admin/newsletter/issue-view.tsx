"use client";

import { useQuery } from "@tanstack/react-query";
import type {
	AdminNewsletterOverview,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminNotice,
	AdminPage,
	AdminPageHeader,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { buttonVariants } from "@updatenight/ui/components/button";
import { useFormatTime } from "@updatenight/ui/components/time-zone";
import { IssueActions } from "./issue-actions";
import { IssueBannerSection } from "./issue-banner";
import { IssueNumbers, IssueTopLinks } from "./issue-numbers";
import {
	type AdminIssueDetail,
	NEWSLETTER_KEYS,
	type NewsletterApi,
} from "./newsletter-api";
import {
	formatDay,
	ISSUE_STATUS_LABEL,
	KIND_LABEL,
	localDayKey,
	plural,
} from "./newsletter-format";
import { ErrorBlock, LoadingBlock } from "./newsletter-parts";

/** While an issue goes out, its numbers are read again this often. */
const SENDING_REFRESH_MS = 10_000;

/** Readers that have the digest of a kind on (daily: with a paid plan). */
function readersOf(
	overview: AdminNewsletterOverview | undefined,
	kind: NewsletterKind
): number | null {
	if (!overview) {
		return null;
	}
	if (kind === "for-you") {
		return overview.counts.forYou ?? 0;
	}
	return kind === "weekly" ? overview.counts.weekly : overview.counts.daily;
}

/** Whether a draft is the one of the next send of its kind. */
function isNextDraft(
	issue: AdminIssueDetail,
	overview: AdminNewsletterOverview | undefined
): boolean {
	if (!overview) {
		return false;
	}
	const next = overview.next[issue.kind];
	return (
		next !== undefined &&
		localDayKey(next, overview.automation.timezone) === issue.periodKey
	);
}

function subtitle(
	issue: AdminIssueDetail,
	formatTime: ReturnType<typeof useFormatTime>
): string {
	const kind = `${KIND_LABEL[issue.kind]} issue for ${formatDay(issue.periodKey)}`;
	// A stopped issue may carry a send time too; only a sent one says "Sent".
	if (issue.status === "sent" && issue.sentAt) {
		return `${kind}. Sent ${formatTime(issue.sentAt, "dateTime")}.`;
	}
	const words =
		issue.writer === "ai" ? "Words by the model" : "Words from templates";
	return `${kind}. ${ISSUE_STATUS_LABEL[issue.status]}. ${words}.`;
}

/** The email as readers get it, with plain links, in a locked frame. */
function EmailPreview({ issue }: { issue: AdminIssueDetail }) {
	return (
		<AdminSection
			description={`${plural(
				issue.content.tools.length,
				"tool"
			)}, ${plural(issue.content.news.length, "story", "stories")} and ${plural(
				issue.content.trending.length,
				"trending pick"
			)}.`}
			title="The email"
		>
			<AdminPanel className="p-2 sm:p-3">
				<iframe
					className="h-[70vh] min-h-[480px] w-full rounded-xl bg-white"
					// Nothing in the email may run or navigate the admin page.
					sandbox=""
					srcDoc={issue.html}
					title={`Preview of ${issue.content.subject}`}
				/>
			</AdminPanel>
		</AdminSection>
	);
}

function IssueBody({
	api,
	issue,
	overview,
}: {
	api: NewsletterApi;
	issue: AdminIssueDetail;
	overview: AdminNewsletterOverview | undefined;
}) {
	return (
		<div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-8">
			<div className="flex flex-col gap-10 lg:order-2">
				{issue.haltReason && (
					<AdminNotice tone="warning">
						Why it stopped: {issue.haltReason}
					</AdminNotice>
				)}
				<IssueActions
					api={api}
					issue={issue}
					publicEnabled={overview?.automation.publicEnabled ?? null}
					readers={readersOf(overview, issue.kind)}
					rebuildable={isNextDraft(issue, overview)}
				/>
				<IssueBannerSection api={api} issue={issue} />
				{issue.status === "skipped" && (
					<AdminNotice>
						Too few new tools and stories for this send, so it was skipped and
						never went out.
					</AdminNotice>
				)}
				{/* A draft or a skipped issue reached nobody: no numbers to show. */}
				{issue.status !== "draft" && issue.status !== "skipped" && (
					<>
						<IssueNumbers stats={issue.stats} />
						<IssueTopLinks links={issue.links} />
					</>
				)}
			</div>
			<div className="lg:order-1">
				<EmailPreview issue={issue} />
			</div>
		</div>
	);
}

/** One issue: the email, its numbers, and for a draft the edit and send. */
export function IssueView({ api, id }: { api: NewsletterApi; id: string }) {
	const { Link } = useAdminKit();
	const formatTime = useFormatTime();
	const issue = useQuery({
		queryKey: NEWSLETTER_KEYS.issue(id),
		queryFn: () => api.issue(id),
		refetchInterval: (query) =>
			query.state.data?.status === "sending" ? SENDING_REFRESH_MS : false,
	});
	const overview = useQuery({
		queryKey: NEWSLETTER_KEYS.overview,
		queryFn: () => api.overview(),
	});
	const back = (
		<Link
			className={buttonVariants({ size: "sm", variant: "secondary" })}
			href={api.overviewHref}
		>
			All issues
		</Link>
	);

	if (issue.isPending) {
		return (
			<AdminPage className="gap-10">
				<AdminPageHeader actions={back} title="Issue" />
				<LoadingBlock className="h-[60vh]" label="Loading the issue" />
			</AdminPage>
		);
	}
	if (issue.isError || !issue.data) {
		return (
			<AdminPage className="gap-10">
				<AdminPageHeader actions={back} title="Issue" />
				{issue.isError ? (
					<ErrorBlock
						message="The issue could not be loaded."
						onRetry={() => issue.refetch()}
					/>
				) : (
					<AdminNotice>
						There is no issue with this address. It may have been removed.
					</AdminNotice>
				)}
			</AdminPage>
		);
	}
	const data = issue.data;
	return (
		<AdminPage className="gap-10">
			<AdminPageHeader
				actions={back}
				subtitle={subtitle(data, formatTime)}
				title={data.content.subject || "Untitled issue"}
			/>
			<IssueBody api={api} issue={data} overview={overview.data} />
		</AdminPage>
	);
}
