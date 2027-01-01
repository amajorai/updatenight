"use client";

import type { FollowTopicItem, FollowTopicKind } from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { Hash, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { followPagePath } from "@/src/lib/follows";
import { isOwnHandle, useOwnHandle } from "@/src/lib/own-handle";
import { forgetLists } from "./follow-bar";
import { FollowToggle } from "./follow-toggle";
import { TopicDaily } from "./topic-daily";

const FOLLOWED = { followed: true, followers: 0, following: null, own: false };

function TopicRow({
	canChange,
	item,
	kind,
}: {
	/** It is the reader's own list. */
	canChange: boolean;
	item: FollowTopicItem;
	kind: FollowTopicKind;
}) {
	const [followed, setFollowed] = useState(true);
	// A new follow starts without a summary.
	const [daily, setDaily] = useState(item.daily);
	const change = useCallback((next: boolean) => {
		setFollowed(next);
		if (!next) {
			setDaily((was) => (was === undefined ? undefined : false));
		}
	}, []);
	const Icon = kind === "tag" ? Hash : LayoutGrid;
	return (
		<li className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-frame px-4 py-3">
			<Link
				className="flex min-h-11 min-w-0 flex-1 items-center gap-4 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={followPagePath(kind, item.key)}
			>
				<Icon
					aria-hidden="true"
					className="size-5 shrink-0 text-foreground/50"
				/>
				<span className="min-w-0">
					<span className="block truncate font-medium text-[15px] text-foreground">
						{item.name}
					</span>
					<span className="block truncate text-[13.5px] text-foreground/60">
						{kind === "tag" ? "Topic" : "Category"}
					</span>
				</span>
			</Link>
			{canChange ? (
				<>
					{followed && daily !== undefined && (
						<TopicDaily
							className="order-last w-full pl-9 sm:order-none sm:w-auto sm:pl-0"
							initial={daily}
							kind={kind}
							name={item.name}
							onSaved={forgetLists}
							targetKey={item.key}
						/>
					)}
					<FollowToggle
						initial={FOLLOWED}
						kind={kind}
						name={item.name}
						onChange={change}
						onSaved={forgetLists}
						targetKey={item.key}
					/>
				</>
			) : (
				<span className="hidden shrink-0 text-[12.5px] text-foreground/60 sm:block">
					Since <LocalTime format="date" value={item.since} />
				</span>
			)}
		</li>
	);
}

/**
 * The topics a person follows. On the reader's own list each one can be
 * unfollowed and has its daily summary; a topic that was unfollowed here
 * stays until the reader leaves, so a wrong press can be undone.
 */
export function FollowTopicList({
	handle,
	topics,
}: {
	/** Whose list it is. */
	handle: string;
	topics: FollowTopicItem[];
}) {
	const [rows] = useState(topics);
	const canChange = isOwnHandle(useOwnHandle(), handle);
	return (
		<ul aria-label="Topics" className="flex flex-col gap-2">
			{rows.map((item) =>
				item.kind === "tag" || item.kind === "category" ? (
					<TopicRow
						canChange={canChange}
						item={item}
						key={`${item.kind}:${item.key}`}
						kind={item.kind}
					/>
				) : null
			)}
		</ul>
	);
}
