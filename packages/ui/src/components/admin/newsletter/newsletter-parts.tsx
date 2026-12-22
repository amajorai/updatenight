"use client";

import { useQueryClient } from "@tanstack/react-query";
import type {
	IssueStatus,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import {
	ADMIN_PANEL_FILL,
	AdminNotice,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import {
	type AdminTaskMessages,
	useAdminTask,
} from "@updatenight/ui/hooks/admin/use-admin-task";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useCallback, useState } from "react";
import { NEWSLETTER_KEYS } from "./newsletter-api";
import {
	ISSUE_STATUS_LABEL,
	SUBSCRIBER_STATUS_LABEL,
} from "./newsletter-format";

/** One number of the page: a label, the figure, and a muted line under it. */
export function StatCard({
	detail,
	label,
	value,
}: {
	detail: ReactNode;
	label: string;
	value: string;
}) {
	return (
		<div
			className={cn(
				"flex h-full flex-col rounded-2xl p-5 sm:p-6",
				ADMIN_PANEL_FILL
			)}
		>
			<span className="text-[15px] text-foreground/60">{label}</span>
			<span className="mt-2 text-[34px] text-foreground tabular-nums leading-none tracking-[-0.03em]">
				{value}
			</span>
			<span className="mt-3 text-[14px] text-foreground/55 leading-snug">
				{detail}
			</span>
		</div>
	);
}

/** A label on the left and its value on the right. */
export function NumberRow({
	label,
	value,
}: {
	label: string;
	value: ReactNode;
}) {
	return (
		<div className="flex items-baseline justify-between gap-4 py-2.5 text-[15px]">
			<span className="text-foreground/60">{label}</span>
			<span className="text-right text-foreground tabular-nums">{value}</span>
		</div>
	);
}

/** A soft panel of rows, as the admin overview lists its pipeline. */
export function RowsPanel({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex flex-col rounded-2xl px-5 py-3 sm:px-6",
				ADMIN_PANEL_FILL,
				className
			)}
		>
			{children}
		</div>
	);
}

/** The grey shape of a block while its data loads. */
export function LoadingBlock({
	className,
	label,
}: {
	className?: string;
	label: string;
}) {
	return (
		<div aria-busy="true" aria-label={label} role="status">
			<Skeleton className={cn("h-40 w-full rounded-2xl", className)} />
		</div>
	);
}

/** A block whose data did not load, with a way to try again. */
export function ErrorBlock({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<AdminNotice tone="warning">
			{message}{" "}
			<Button
				className="ml-1 align-baseline"
				onClick={onRetry}
				size="xs"
				variant="secondary"
			>
				Try again
			</Button>
		</AdminNotice>
	);
}

const DOT = {
	amber: "bg-amber-400",
	green: "bg-emerald-500",
	grey: "bg-foreground/25",
	red: "bg-rose-500",
	blue: "bg-sky-500",
} as const;

const ISSUE_DOT: Record<IssueStatus, keyof typeof DOT> = {
	draft: "amber",
	sending: "blue",
	sent: "green",
	halted: "red",
	skipped: "grey",
};

const SUBSCRIBER_DOT: Record<SubscriberStatus, keyof typeof DOT> = {
	pending: "amber",
	active: "green",
	unsubscribed: "grey",
	bounced: "red",
	complained: "red",
};

/** A status as a coloured dot and its word, as the admin overview shows jobs. */
function StatusDot({
	colour,
	label,
}: {
	colour: keyof typeof DOT;
	label: string;
}) {
	return (
		<span className="inline-flex items-center gap-2 whitespace-nowrap">
			<span
				aria-hidden
				className={cn("size-2 shrink-0 rounded-full", DOT[colour])}
			/>
			{label}
		</span>
	);
}

export function IssueStatusLabel({ status }: { status: IssueStatus }) {
	return (
		<StatusDot colour={ISSUE_DOT[status]} label={ISSUE_STATUS_LABEL[status]} />
	);
}

export function SubscriberStatusLabel({
	status,
}: {
	status: SubscriberStatus;
}) {
	return (
		<StatusDot
			colour={SUBSCRIBER_DOT[status]}
			label={SUBSCRIBER_STATUS_LABEL[status]}
		/>
	);
}

/**
 * Runs one newsletter write, toasts how it went and reloads every
 * newsletter block, since a write changes numbers in more than one. `busy`
 * names the write that is running, so its button can say so.
 */
export function useNewsletterWrite() {
	const runTask = useAdminTask();
	const queryClient = useQueryClient();
	const [busy, setBusy] = useState<string | null>(null);
	const run = useCallback(
		async (
			name: string,
			request: () => Promise<unknown>,
			messages: AdminTaskMessages
		): Promise<boolean> => {
			setBusy(name);
			try {
				const ok = await runTask(request, messages);
				await queryClient.invalidateQueries({ queryKey: NEWSLETTER_KEYS.all });
				return ok;
			} finally {
				setBusy(null);
			}
		},
		[queryClient, runTask]
	);
	return { busy, run };
}
