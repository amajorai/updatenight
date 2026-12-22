"use client";

import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { Spinner } from "@updatenight/ui/components/spinner";
import { Switch } from "@updatenight/ui/components/switch";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { useId, useState } from "react";
import { toast } from "sonner";
import { TimeAgo } from "@/src/components/time-ago";
import { type ActivityItem, groupActivity } from "./agent-activity";
import {
	AgentApiError,
	fetchActivity,
	fetchAgentSettings,
	saveAgentSettings,
	undoActivity,
} from "./agent-api";
import { ActionChip, pill } from "./approve-card";

export const ACTIVITY_QUERY_KEY = ["agent-activity"] as const;
const SETTINGS_QUERY_KEY = ["agent-settings"] as const;

function errorText(error: unknown, fallback: string): string {
	return error instanceof AgentApiError ? error.message : fallback;
}

function ActivityRow({ item }: { item: ActivityItem }) {
	const queryClient = useQueryClient();
	const undo = useMutation({
		mutationFn: () => undoActivity(item.id),
		onError: (error) => toast.error(errorText(error, "Couldn't undo that.")),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ACTIVITY_QUERY_KEY }),
	});

	return (
		<li className="flex min-h-12 items-center gap-2.5 py-2">
			<ActionChip kind={item.kind} tone={item.undone ? "undone" : undefined} />
			<div className="min-w-0 flex-1">
				<p className="text-[14px] leading-snug">{item.summary}</p>
				<p className="text-[13px] text-muted-foreground">
					<TimeAgo value={item.createdAt} />
					{item.undone ? " · Undone" : null}
				</p>
			</div>
			{item.undo && !item.undone ? (
				<button
					className={cn(pill, "bg-muted text-foreground hover:bg-muted/70")}
					disabled={undo.isPending}
					onClick={() => undo.mutate()}
					type="button"
				>
					{undo.isPending ? <Spinner /> : null}
					Undo
				</button>
			) : null}
		</li>
	);
}

/**
 * The server's log of what the agent changed for the member, newest first in
 * Today and Earlier, with Undo where the server allows it.
 */
export function ActivityList() {
	const { zone } = useTimeZone();
	const query = useInfiniteQuery({
		queryKey: ACTIVITY_QUERY_KEY,
		queryFn: ({ pageParam }) => fetchActivity(pageParam),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		retry: 1,
	});

	if (query.isPending) {
		return (
			<div
				className="flex flex-1 items-center justify-center gap-2 text-[13px] text-muted-foreground"
				role="status"
			>
				<Spinner />
				Loading activity
			</div>
		);
	}

	if (query.isError) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
				<p className="text-[14px] text-muted-foreground">
					{errorText(query.error, "Couldn't load activity.")}
				</p>
				<button
					className={cn(pill, "bg-muted text-foreground hover:bg-muted/70")}
					onClick={() => query.refetch()}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}

	const items = query.data.pages.flatMap((page) => page.items);
	if (items.length === 0) {
		return (
			<div className="flex flex-1 items-center justify-center px-8 text-center">
				<p
					className="max-w-[26ch] text-[14px] text-muted-foreground"
					data-testid="agent-activity-empty"
				>
					Nothing yet. Changes the agent makes for you show here.
				</p>
			</div>
		);
	}

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
			{groupActivity(items, Date.now(), zone).map((group) => (
				<section className="pt-3" key={group.label}>
					<h3 className="pb-1 font-medium text-[13px] text-muted-foreground">
						{group.label}
					</h3>
					<ul>
						{group.items.map((item) => (
							<ActivityRow item={item} key={item.id} />
						))}
					</ul>
				</section>
			))}
			{query.hasNextPage ? (
				<div className="flex justify-center pt-3">
					<button
						className={cn(pill, "bg-muted text-foreground hover:bg-muted/70")}
						disabled={query.isFetchingNextPage}
						onClick={() => query.fetchNextPage()}
						type="button"
					>
						{query.isFetchingNextPage ? <Spinner /> : null}
						Show more
					</button>
				</div>
			) : null}
		</div>
	);
}

/**
 * "Don't ask before changes": the server's askBeforeWrites, turned round.
 * Only saving a tool skips the card; every other change asks whatever it says.
 */
export function AskSetting() {
	const id = useId();
	const queryClient = useQueryClient();
	const [saving, setSaving] = useState(false);
	const settings = useQuery({
		queryKey: SETTINGS_QUERY_KEY,
		queryFn: fetchAgentSettings,
		retry: 1,
	});

	const change = async (dontAsk: boolean) => {
		const previous = settings.data;
		setSaving(true);
		queryClient.setQueryData(SETTINGS_QUERY_KEY, { askBeforeWrites: !dontAsk });
		try {
			const saved = await saveAgentSettings(!dontAsk);
			queryClient.setQueryData(SETTINGS_QUERY_KEY, saved);
		} catch (error) {
			queryClient.setQueryData(SETTINGS_QUERY_KEY, previous);
			toast.error(errorText(error, "Couldn't save the setting."));
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center justify-between gap-4">
				<label className="font-medium text-[14px]" htmlFor={id}>
					Don't ask before changes
				</label>
				<Switch
					checked={settings.data ? !settings.data.askBeforeWrites : false}
					disabled={!settings.data || saving}
					id={id}
					onCheckedChange={(checked) => change(checked)}
				/>
			</div>
			<p className="text-[13px] text-muted-foreground">
				{settings.isError
					? errorText(settings.error, "Couldn't load this setting.")
					: "Saving a tool runs at once. Posts, edits, deletes and account changes always ask."}
			</p>
		</div>
	);
}
