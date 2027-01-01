"use client";

import {
	FOLLOWING_GROUP_NAMES,
	type FollowingGroup,
	type FollowingRowKind,
	followTopicPath,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight, ChevronDown, Layers } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import { feedPart, keepFeedPart, returnToFeed } from "@/src/lib/feed-spot";
import { FeedSkeleton } from "./feed-live/feed-skeleton";
import { FEED_ROW } from "./feed-row-classes";
import {
	type ApiSingleItem,
	mixedKey,
	type SingleItem,
	toSingleItem,
} from "./mixed-items";
import { FromTopic, MixedRow } from "./mixed-row";

const NOUNS: Record<FollowingRowKind, string> = {
	entry: "tools",
	news: "stories",
	post: "posts",
};

const number = new Intl.NumberFormat("en-US");

/** "12 new tools" */
export function groupTitle(group: FollowingGroup): string {
	return `${number.format(group.total)} new ${NOUNS[group.itemKind]}`;
}

/** "Alpha, Beta, Gamma and more"; three posts of one person name them once. */
export function groupNames({ names, total }: FollowingGroup): string {
	const list = names.join(", ");
	const more = names.length === FOLLOWING_GROUP_NAMES && total > names.length;
	return more ? `${list} and more` : list;
}

/** What a group shows, kept for Back to the feed. */
interface Shown {
	/** Null until they were read. */
	items: SingleItem[] | null;
	open: boolean;
}

const CLOSED: Shown = { items: null, open: false };

/**
 * Several new things of one topic on one day, as one row of Following that
 * opens: a topic with many new tools leaves the room to everything else.
 */
export function FeedGroupRow({
	authenticated,
	group,
}: {
	authenticated: boolean;
	group: FollowingGroup;
}) {
	const part = `following-group:${group.id}`;
	const [shown, setShown] = useState<Shown>(
		() => feedPart<Shown>(returnToFeed(), part) ?? CLOSED
	);
	const [failed, setFailed] = useState(false);
	const reading = useRef(false);
	const listId = useId();
	const { items, open } = shown;

	useEffect(() => {
		if (items) {
			keepFeedPart(part, { items, open });
		}
	}, [items, open, part]);

	async function read() {
		if (reading.current) {
			return;
		}
		reading.current = true;
		setFailed(false);
		try {
			const answer = await apiGet<{ items: ApiSingleItem[] }>(
				`/api/feed/following/group?kind=${group.itemKind}&ids=${group.ids.join(",")}`
			);
			const found = answer.items.map(toSingleItem);
			setShown((current) => ({ ...current, items: found }));
		} catch {
			setFailed(true);
		} finally {
			reading.current = false;
		}
	}

	function toggle() {
		setShown({ items, open: !open });
		if (!(open || items)) {
			read();
		}
	}

	return (
		<section>
			<FromTopic topic={group.topic} />
			<button
				aria-controls={listId}
				aria-expanded={open}
				className={cn(
					FEED_ROW,
					"w-full items-center text-left outline-none transition-colors duration-200 hover:bg-frame/60 focus-visible:ring-2 focus-visible:ring-ring"
				)}
				onClick={toggle}
				type="button"
			>
				<span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-frame">
					<Layers
						aria-hidden="true"
						className="size-5 text-foreground/50"
						strokeWidth={1.8}
					/>
				</span>
				<span className="min-w-0 flex-1">
					<span className="block font-semibold text-[15px] text-foreground leading-5">
						{groupTitle(group)}
					</span>
					<span className="mt-0.5 block truncate text-[14px] text-foreground/60">
						{groupNames(group)}
					</span>
				</span>
				<ChevronDown
					aria-hidden="true"
					className={cn(
						"size-5 shrink-0 text-foreground/50 transition-transform duration-200 motion-reduce:transition-none",
						open && "rotate-180"
					)}
				/>
			</button>
			<div className="space-y-1" hidden={!open} id={listId}>
				{open && (
					<GroupItems
						authenticated={authenticated}
						failed={failed}
						group={group}
						items={items}
						onRetry={read}
					/>
				)}
			</div>
		</section>
	);
}

function GroupItems({
	authenticated,
	failed,
	group,
	items,
	onRetry,
}: {
	authenticated: boolean;
	failed: boolean;
	group: FollowingGroup;
	items: SingleItem[] | null;
	onRetry: () => void;
}) {
	if (failed) {
		return (
			<div
				className="flex flex-wrap items-center justify-center gap-3 py-3 text-[13.5px] text-foreground/60"
				role="alert"
			>
				Could not load these.
				<button className={SECONDARY_ACTION} onClick={onRetry} type="button">
					Try again
				</button>
			</div>
		);
	}
	if (items === null) {
		return <FeedSkeleton label="Loading the group" rows={3} />;
	}
	return (
		<>
			{items.map((item) => (
				<MixedRow
					authenticated={authenticated}
					item={item}
					key={mixedKey(item)}
				/>
			))}
			{group.total > group.ids.length && (
				<div className="flex justify-center py-3">
					<Link
						className={SECONDARY_ACTION}
						href={followTopicPath(group.topic.kind, group.topic.key)}
					>
						See all in {group.topic.name}
						<ArrowRight aria-hidden="true" className="size-4" />
					</Link>
				</div>
			)}
		</>
	);
}
