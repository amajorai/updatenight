"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CatalogEntryKind } from "@updatenight/types";
import {
	ADMIN_PANEL_FILL,
	AdminPageHeader as PageHeader,
	AdminPageMeta as PageMeta,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { useState } from "react";
import { toast } from "sonner";
import { REPORT_REASONS } from "@/src/components/card-feedback/report-dialog";
import { openPostHistory } from "@/src/components/community/post-history/history-address";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { entryHref } from "@/src/lib/catalog-entry";
import { personPagePath } from "@/src/lib/person-page";
import { guardActions } from "@/src/lib/two-step/confirm";
import type {
	ReportAction,
	ReportGroupRow,
	ReportStatus,
	ReportTargetType,
} from "./actions";
import { fetchReportsAction, resolveReportAction } from "./actions";
import { UnreadPosts } from "./unread-posts";

// The API may ask for a second step before it does these.
const guarded = guardActions({ fetchReportsAction, resolveReportAction });

const REPORTS_QUERY_KEY = ["admin", "reports"] as const;

const STATUSES: { label: string; value: ReportStatus }[] = [
	{ label: "Open", value: "open" },
	{ label: "Resolved", value: "resolved" },
	{ label: "Dismissed", value: "dismissed" },
];

const TYPE_LABELS: Record<ReportTargetType, string> = {
	post: "Post",
	reply: "Reply",
	news: "News",
	entry: "Entry",
	message: "Message",
	todo: "Todo",
};

const TYPE_COLORS: Record<ReportTargetType, string> = {
	post: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
	reply: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
	news: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
	entry: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
	message: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-400",
	todo: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
};

/** The reason in the words the person who reported it chose. */
const reasonLabel = (reason: string) =>
	REPORT_REASONS.find(({ value }) => value === reason)?.label ?? reason;

const DONE_MESSAGES: Record<ReportAction, string> = {
	dismiss: "Reports dismissed.",
	resolve: "Reports resolved.",
	hide: "Hidden and resolved.",
};

/** What was done with a post that the automatic check held. */
const HELD_MESSAGES: Record<ReportAction, string> = {
	dismiss: "The post shows again.",
	resolve: "The post stays hidden.",
	hide: "The post stays hidden.",
};

/**
 * The automatic check hid it and nobody has shown it again. One that its
 * author deleted is gone, so there is nothing left to show again.
 */
const isHeld = (row: ReportGroupRow) =>
	Boolean(row.held) && row.preview?.status === "hidden" && !row.preview.deleted;

/** The kinds "Hide" works for. */
const HIDEABLE: readonly ReportTargetType[] = ["post", "reply", "todo"];

/** Only what still shows can be hidden. */
const canHide = (row: ReportGroupRow) =>
	HIDEABLE.includes(row.targetType) &&
	Boolean(row.preview) &&
	!row.preview?.deleted &&
	!isHeld(row);

/** The automatic check reports a reply as a post, so the post itself says it. */
const shownType = (row: ReportGroupRow): ReportTargetType =>
	row.preview?.reply ? "reply" : row.targetType;

/** Where the admin can see the reported target, or null when it is gone. */
function targetHref(row: ReportGroupRow): string | null {
	const preview = row.preview;
	if (!preview || preview.deleted) {
		return null;
	}
	switch (row.targetType) {
		case "post":
		case "reply":
			// A reply is a post, with its own page.
			return `/posts/${row.targetId}`;
		case "news":
			return preview.sourceUrl ?? null;
		case "entry":
			return preview.kind && preview.slug
				? entryHref({
						kind: preview.kind as CatalogEntryKind,
						slug: preview.slug,
						componentSlug: preview.componentSlug,
					})
				: null;
		case "todo":
			return preview.authorHandle
				? personPagePath(preview.authorHandle, { tab: "todos" })
				: null;
		default:
			return null;
	}
}

/** The line that names the reported target. */
function previewTitle(row: ReportGroupRow): string {
	const preview = row.preview;
	if (!preview) {
		return "Target no longer exists";
	}
	if (row.targetType === "news") {
		return preview.title ?? "Untitled story";
	}
	if (row.targetType === "entry") {
		return `${preview.name ?? preview.slug ?? row.targetId} (${preview.kind ?? "entry"})`;
	}
	if (row.targetType === "message") {
		// The sender may have no public profile, so there may be no handle.
		const handle = preview.authorHandle ? ` @${preview.authorHandle}` : "";
		return `${preview.authorName ?? "Unknown"}${handle}`;
	}
	const hidden = preview.status === "hidden" ? " · hidden" : "";
	const state = preview.deleted ? " · deleted by its author" : hidden;
	return `${preview.authorName ?? "Unknown"} @${preview.authorHandle ?? "?"}${state}`;
}

/** The messages before a reported one, as the report copied them. */
function MessageContext({ row }: { row: ReportGroupRow }) {
	const context = row.preview?.context ?? [];
	if (context.length === 0) {
		return null;
	}
	const author = row.preview?.authorName ?? "Sender";
	return (
		<ul className="flex flex-col gap-1 text-muted-foreground/80 text-xs">
			{context.map((line, at) => (
				<li
					className="whitespace-pre-wrap break-words"
					// biome-ignore lint/suspicious/noArrayIndexKey: the copied lines never move
					key={at}
				>
					{line.byAuthor ? author : "The other person"}: {line.body}
				</li>
			))}
		</ul>
	);
}

/** The soft fill of admin panels; the soft buttons on it take the page colour. */
const CARD = `flex flex-col gap-3 rounded-2xl p-4 ${ADMIN_PANEL_FILL}`;

/** The shape of one report, for the skeleton. */
function ReportSample() {
	return (
		<div className={CARD}>
			<div className="flex items-center gap-2">
				<div className="h-5 w-14 rounded-full bg-muted" />
				<p className="font-medium text-sm">2 reports</p>
				<div className="h-5 w-16 rounded-full bg-muted" />
				<p className="ml-auto text-xs">1 January, 12:00</p>
			</div>
			<div className="flex flex-col gap-1 text-sm">
				<p>Title of what was reported</p>
				<p>The first words of what was reported, over one line or two.</p>
			</div>
			<div className="flex gap-2">
				<div className="h-8 w-20 rounded-full bg-muted" />
				<div className="h-8 w-20 rounded-full bg-muted" />
			</div>
		</div>
	);
}

function ReportCard({
	onAction,
	row,
}: {
	onAction: (row: ReportGroupRow, action: ReportAction) => void;
	row: ReportGroupRow;
}) {
	const held = isHeld(row);
	// A hidden post has no page to open.
	const href = held ? null : targetHref(row);
	const type = shownType(row);
	const external = row.targetType === "news";
	const hasHistory = row.targetType === "post" || row.targetType === "reply";
	return (
		<li className={CARD}>
			<div className="flex flex-wrap items-center gap-2">
				<Badge
					className={`border-transparent ${TYPE_COLORS[type]}`}
					variant="outline"
				>
					{TYPE_LABELS[type]}
				</Badge>
				<span className="font-medium text-sm">
					{row.count} {row.count === 1 ? "report" : "reports"}
				</span>
				{held && (
					<Badge className="bg-background" variant="secondary">
						Held by the automatic check
					</Badge>
				)}
				{Object.entries(row.reasons).map(([reason, count]) => (
					<Badge key={reason} variant="outline">
						{reasonLabel(reason)}
						{count > 1 ? ` ×${count}` : ""}
					</Badge>
				))}
				<span className="ml-auto text-muted-foreground text-xs">
					<LocalTime format="dateTime" value={row.lastReportedAt} />
				</span>
			</div>
			<div className="flex flex-col gap-1">
				{href ? (
					<a
						className="text-sm hover:underline"
						href={href}
						rel="noopener noreferrer"
						target="_blank"
					>
						{previewTitle(row)}
						{external ? " ↗" : ""}
					</a>
				) : (
					<span className="text-muted-foreground text-sm">
						{previewTitle(row)}
					</span>
				)}
				<MessageContext row={row} />
				{row.preview?.body && (
					<p className="whitespace-pre-wrap break-words text-muted-foreground text-sm">
						{row.preview.body}
					</p>
				)}
			</div>
			{row.notes.length > 0 && (
				<ul className="flex flex-col gap-1 border-border border-l-2 pl-3">
					{row.notes.map((note) => (
						<li className="text-xs" key={`${note.at}-${note.note}`}>
							<span className="text-muted-foreground">
								{reasonLabel(note.reason)}:{" "}
							</span>
							{note.note}
						</li>
					))}
				</ul>
			)}
			{(row.status === "open" || hasHistory) && (
				<div className="flex flex-wrap gap-2">
					{row.status === "open" && (
						<>
							<Button
								onClick={() => onAction(row, "dismiss")}
								size="sm"
								variant="outline"
							>
								{held ? "Show again" : "Dismiss"}
							</Button>
							<Button
								onClick={() => onAction(row, "resolve")}
								size="sm"
								variant="secondary"
							>
								{held ? "Keep hidden" : "Resolve"}
							</Button>
						</>
					)}
					{row.status === "open" && canHide(row) && (
						<Button
							onClick={() => onAction(row, "hide")}
							size="sm"
							variant="destructive"
						>
							Hide
						</Button>
					)}
					{hasHistory && (
						<Button
							onClick={() => openPostHistory(row.targetId)}
							size="sm"
							variant="ghost"
						>
							Edit history
						</Button>
					)}
				</div>
			)}
		</li>
	);
}

export function ReportsList({ items }: { items: ReportGroupRow[] }) {
	const queryClient = useQueryClient();
	const [status, setStatus] = useState<ReportStatus>("open");
	const queryKey = [...REPORTS_QUERY_KEY, status];

	const { data = [], isPending } = useQuery({
		queryKey,
		queryFn: () => guarded.fetchReportsAction(status),
		initialData: status === "open" ? items : undefined,
	});

	async function act(row: ReportGroupRow, action: ReportAction) {
		const sameTarget = (other: ReportGroupRow) =>
			other.targetType === row.targetType && other.targetId === row.targetId;
		queryClient.setQueryData<ReportGroupRow[]>(queryKey, (prev) =>
			(prev ?? []).filter((other) => !sameTarget(other))
		);
		const result = await guarded.resolveReportAction(
			row.targetType,
			row.targetId,
			action
		);
		queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY });
		if (!result.ok) {
			toast.error(result.error ?? "Update failed.");
			return;
		}
		if (action === "hide" && !result.hidden) {
			toast.success("Resolved. Nothing was hidden: edit the target by hand.");
			return;
		}
		toast.success((isHeld(row) ? HELD_MESSAGES : DONE_MESSAGES)[action]);
	}

	const total = data.reduce((sum, row) => sum + row.count, 0);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-6">
			<PageHeader
				actions={
					<PageMeta>
						{data.length} {data.length === 1 ? "target" : "targets"} · {total}{" "}
						{total === 1 ? "report" : "reports"}
					</PageMeta>
				}
				title="Reports"
			/>
			<UnreadPosts />
			<div className="flex items-center gap-2">
				{STATUSES.map((option) => (
					<Button
						aria-pressed={status === option.value}
						key={option.value}
						onClick={() => setStatus(option.value)}
						size="sm"
						variant={status === option.value ? "secondary" : "ghost"}
					>
						{option.label}
					</Button>
				))}
			</div>
			{isPending && (
				<ContentSkeleton label="Loading the reports">
					<div className="flex flex-col gap-3">
						<Repeat count={3}>{(index) => <ReportSample key={index} />}</Repeat>
					</div>
				</ContentSkeleton>
			)}
			{!isPending && data.length === 0 && (
				<EmptyState title="No reports to review" />
			)}
			{data.length > 0 && (
				<ul className="flex flex-col gap-3">
					{data.map((row) => (
						<ReportCard
							key={`${row.targetType}:${row.targetId}`}
							onAction={act}
							row={row}
						/>
					))}
				</ul>
			)}
		</div>
	);
}
