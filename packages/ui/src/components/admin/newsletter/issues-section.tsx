"use client";

import type {
	IssueStats,
	IssueSummary,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { ARCHIVE_KINDS } from "@updatenight/types/newsletter";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	ADMIN_PANEL_FILL,
	AdminNotice,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@updatenight/ui/components/table";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import type { DraftResult, NewsletterApi } from "./newsletter-api";
import {
	clickRate,
	DRAFT_NOTES,
	formatCount,
	formatDay,
	formatRate,
	KIND_LABEL,
	openRate,
} from "./newsletter-format";
import { IssueStatusLabel, useNewsletterWrite } from "./newsletter-parts";

/** Rows of the admin tables: soft lines, never outlines. */
export const TABLE_ROW_CLASS =
	"border-foreground/[0.06] hover:bg-foreground/[0.03]";
export const TABLE_PANEL_CLASS = cn(
	"rounded-2xl px-2 py-1 sm:px-3",
	ADMIN_PANEL_FILL
);

const NUMBER_CELL = "text-right tabular-nums";

type IssueRow = IssueSummary & { stats: IssueStats };

const SUBJECT_LINK_CLASS =
	"font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline";

/** One issue on a phone, where a wide table does not fit. */
function IssueListItem({
	api,
	issue,
}: {
	api: NewsletterApi;
	issue: IssueRow;
}) {
	const { Link } = useAdminKit();
	const { stats } = issue;
	const going = issue.status !== "draft" && issue.status !== "skipped";
	return (
		<li className="flex flex-col gap-1 px-3 py-3 text-[15px]">
			<Link className={SUBJECT_LINK_CLASS} href={api.issueHref(issue.id)}>
				{issue.subject || "Untitled issue"}
			</Link>
			<span className="flex flex-wrap items-center gap-x-3 text-[14px] text-foreground/60">
				<span className="tabular-nums">{formatDay(issue.periodKey)}</span>
				<span>{KIND_LABEL[issue.kind]}</span>
				<IssueStatusLabel status={issue.status} />
			</span>
			{going && (
				<span className="text-[14px] text-foreground/60 tabular-nums">
					{formatCount(stats.recipients)} recipients,{" "}
					{formatRate(openRate(stats))} opened, {formatRate(clickRate(stats))}{" "}
					clicked
				</span>
			)}
		</li>
	);
}

function IssueTableRow({
	api,
	issue,
}: {
	api: NewsletterApi;
	issue: IssueRow;
}) {
	const { Link } = useAdminKit();
	const { stats } = issue;
	const going = issue.status !== "draft" && issue.status !== "skipped";
	const count = (value: number) => (going ? formatCount(value) : "–");
	return (
		<TableRow className={TABLE_ROW_CLASS}>
			<TableCell className="tabular-nums">
				{formatDay(issue.periodKey)}
			</TableCell>
			<TableCell>{KIND_LABEL[issue.kind]}</TableCell>
			{/* max-w-0 with w-full: the subject takes the room the numbers leave and truncates, so every column fits. */}
			<TableCell className="w-full max-w-0 truncate">
				<Link className={SUBJECT_LINK_CLASS} href={api.issueHref(issue.id)}>
					{issue.subject || "Untitled issue"}
				</Link>
			</TableCell>
			<TableCell>
				<IssueStatusLabel status={issue.status} />
			</TableCell>
			<TableCell className={NUMBER_CELL}>{count(stats.recipients)}</TableCell>
			<TableCell className={NUMBER_CELL}>{count(stats.delivered)}</TableCell>
			<TableCell className={NUMBER_CELL}>
				{formatRate(openRate(stats))}
			</TableCell>
			<TableCell className={NUMBER_CELL}>
				{formatRate(clickRate(stats))}
			</TableCell>
			<TableCell className={NUMBER_CELL}>{count(stats.unsubscribed)}</TableCell>
			<TableCell className={NUMBER_CELL}>{count(stats.bounced)}</TableCell>
		</TableRow>
	);
}

/**
 * "Make a draft" for the next weekly and the next daily issue. For You has
 * no words to check first: the automation makes it, one per reader.
 */
function DraftButtons({ api }: { api: NewsletterApi }) {
	const { Link } = useAdminKit();
	const { busy, run } = useNewsletterWrite();
	const [made, setMade] = useState<DraftResult | null>(null);

	async function makeDraft(kind: NewsletterKind) {
		setMade(null);
		await run(
			kind,
			async () => {
				const result = await api.makeDraft(kind, false);
				if (result.ok) {
					setMade(result);
				}
				return result;
			},
			{ failure: "The draft could not be made" }
		);
	}

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap gap-2">
				{ARCHIVE_KINDS.map((kind) => (
					<Button
						disabled={busy !== null}
						key={kind}
						onClick={() => makeDraft(kind)}
						size="sm"
						variant="secondary"
					>
						{busy === kind
							? "Making the draft…"
							: `Make the next ${KIND_LABEL[kind].toLowerCase()} draft`}
					</Button>
				))}
			</div>
			{made?.status && (
				<AdminNotice
					action={
						made.issueId && made.status !== "empty" ? (
							<Link href={api.issueHref(made.issueId)}>Open the issue</Link>
						) : undefined
					}
					tone={made.status === "made" ? "success" : "neutral"}
				>
					{DRAFT_NOTES[made.status]}
				</AdminNotice>
			)}
		</div>
	);
}

/** Every recent issue with its numbers; a subject opens the issue. */
export function IssuesSection({
	api,
	issues,
}: {
	api: NewsletterApi;
	issues: readonly IssueRow[];
}) {
	return (
		<AdminSection
			description="The last 30 issues. Rates count readers that opened or clicked against the emails delivered."
			title="Issues"
		>
			<DraftButtons api={api} />
			{issues.length === 0 ? (
				<AdminNotice>
					No issue yet. Make a draft above, or turn the automation on.
				</AdminNotice>
			) : (
				<>
					<ul
						className={cn(
							"flex flex-col divide-y divide-foreground/[0.06] md:hidden",
							TABLE_PANEL_CLASS
						)}
					>
						{issues.map((issue) => (
							<IssueListItem api={api} issue={issue} key={issue.id} />
						))}
					</ul>
					<div className={cn("hidden md:block", TABLE_PANEL_CLASS)}>
						<Table>
							<TableHeader>
								<TableRow className={TABLE_ROW_CLASS}>
									<TableHead>Day</TableHead>
									<TableHead>Kind</TableHead>
									<TableHead>Subject</TableHead>
									<TableHead>Status</TableHead>
									<TableHead className={NUMBER_CELL}>Recipients</TableHead>
									<TableHead className={NUMBER_CELL}>Delivered</TableHead>
									<TableHead className={NUMBER_CELL}>Open rate</TableHead>
									<TableHead className={NUMBER_CELL}>Click rate</TableHead>
									<TableHead className={NUMBER_CELL}>Unsubscribed</TableHead>
									<TableHead className={NUMBER_CELL}>Bounced</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{issues.map((issue) => (
									<IssueTableRow api={api} issue={issue} key={issue.id} />
								))}
							</TableBody>
						</Table>
					</div>
				</>
			)}
		</AdminSection>
	);
}
