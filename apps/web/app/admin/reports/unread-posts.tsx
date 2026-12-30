"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ADMIN_PANEL_FILL } from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { articlePath } from "@/src/lib/articles";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	fetchUnreadAction,
	settleUnreadAction,
	type UnreadAction,
	type UnreadPostRow,
} from "./unread-actions";

// The API may ask for a second step before it does these.
const guarded = guardActions({ fetchUnreadAction, settleUnreadAction });

const QUERY_KEY = ["admin", "unread-posts"] as const;

/** Rows shown at first: the reports under them matter more. */
const FIRST_ROWS = 3;

const DONE_MESSAGES: Record<UnreadAction, string> = {
	hide: "The post is hidden.",
	keep: "The post stays up.",
};

function UnreadRow({
	onAction,
	row,
}: {
	onAction: (row: UnreadPostRow, action: UnreadAction) => void;
	row: UnreadPostRow;
}) {
	const writer = `${row.authorName} @${row.authorHandle}`;
	return (
		<article className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-x-2 text-sm">
				<Link
					className="hover:underline"
					href={row.article ? articlePath(row.id) : `/posts/${row.id}`}
				>
					{row.article ? "Article" : "Post"} by {writer}
				</Link>
				<span className="text-muted-foreground text-xs">
					<LocalTime format="dateTime" value={row.createdAt} />
				</span>
			</div>
			<p className="whitespace-pre-wrap break-words text-muted-foreground text-sm">
				{row.body}
			</p>
			<p className="text-xs">
				{row.gaveUp
					? "The check tried several times and stopped."
					: "The check still waits for an answer."}
			</p>
			<div className="flex flex-wrap gap-2">
				<Button
					onClick={() => onAction(row, "keep")}
					size="sm"
					variant="secondary"
				>
					Keep it up
				</Button>
				<Button
					onClick={() => onAction(row, "hide")}
					size="sm"
					variant="destructive"
				>
					Hide
				</Button>
			</div>
		</article>
	);
}

/** The posts that the automatic check could not read. Nothing without any. */
export function UnreadPosts() {
	const queryClient = useQueryClient();
	const [all, setAll] = useState(false);
	const { data = [] } = useQuery({
		queryKey: QUERY_KEY,
		queryFn: () => guarded.fetchUnreadAction(),
	});

	async function act(row: UnreadPostRow, action: UnreadAction) {
		queryClient.setQueryData<UnreadPostRow[]>(QUERY_KEY, (prev) =>
			(prev ?? []).filter(({ id }) => id !== row.id)
		);
		const result = await guarded.settleUnreadAction(row.id, action);
		queryClient.invalidateQueries({ queryKey: QUERY_KEY });
		if (!result.ok) {
			toast.error(result.error ?? "Update failed.");
			return;
		}
		toast.success(DONE_MESSAGES[action]);
	}

	if (data.length === 0) {
		return null;
	}
	return (
		<section
			aria-labelledby="unread-posts-title"
			className={`flex flex-col gap-4 rounded-2xl p-4 ${ADMIN_PANEL_FILL}`}
		>
			<div className="flex flex-col gap-1">
				<h2 className="font-medium text-sm" id="unread-posts-title">
					Not read by the automatic check ({data.length})
				</h2>
				<p className="text-muted-foreground text-sm">
					Everybody can see these posts, but the check got no answer about them.
					Please read them yourself.
				</p>
			</div>
			{(all ? data : data.slice(0, FIRST_ROWS)).map((row) => (
				<UnreadRow key={row.id} onAction={act} row={row} />
			))}
			{!all && data.length > FIRST_ROWS && (
				<Button
					className="self-start"
					onClick={() => setAll(true)}
					size="sm"
					variant="outline"
				>
					Show all {data.length}
				</Button>
			)}
		</section>
	);
}
