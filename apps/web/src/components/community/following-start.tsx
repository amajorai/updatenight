"use client";

import type { FollowSuggestion, FollowTargetKind } from "@updatenight/types";
import { EmptyState } from "@updatenight/ui/components/empty";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FollowToggle } from "@/src/components/follows/follow-toggle";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import { followersLabel, followPagePath } from "@/src/lib/follows";
import { FeedSkeleton } from "./feed-live/feed-skeleton";

const SUGGESTIONS_PATH = "/api/feed/following/suggestions";

const TOPIC_LINE: Partial<Record<FollowTargetKind, string>> = {
	category: "Category",
	tag: "Topic",
};

/** The line under a name: what they do, else how many follow them. */
export function suggestionLine(item: FollowSuggestion): string {
	if (item.summary) {
		return item.summary;
	}
	if (item.followers > 0) {
		return followersLabel(item.followers);
	}
	return TOPIC_LINE[item.kind] ?? `@${item.key}`;
}

function SuggestionRow({
	item,
	onChange,
}: {
	item: FollowSuggestion;
	onChange: (path: string, followed: boolean) => void;
}) {
	const path = followPagePath(item.kind, item.key);
	const change = useCallback(
		(followed: boolean) => onChange(path, followed),
		[onChange, path]
	);
	return (
		<li className="flex items-center gap-3 rounded-2xl bg-frame px-4 py-3">
			<Link
				className="flex min-w-0 flex-1 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={path}
			>
				<EntryLogoTile
					className="size-11 shrink-0 rounded-[12px] font-display text-xl"
					logo={item.logo}
					name={item.name}
				/>
				<span className="min-w-0">
					<span className="block truncate font-medium text-[15px] text-foreground">
						{item.name}
					</span>
					<span className="block truncate text-[13.5px] text-foreground/60">
						{suggestionLine(item)}
					</span>
				</span>
			</Link>
			<FollowToggle
				initial={{
					followed: false,
					followers: item.followers,
					following: null,
					own: false,
				}}
				kind={item.kind}
				name={item.name}
				onChange={change}
				targetKey={item.key}
			/>
		</li>
	);
}

/**
 * Following with no rows: people, publishers and topics to follow, from what
 * is followed and active on Update Night, and a button to the feed once one is.
 */
export function FollowingStart({
	busy,
	failed,
	following,
	onShow,
}: {
	/** The feed is being read again. */
	busy: boolean;
	/** The last read of the feed failed. */
	failed: boolean;
	/** How many people, publishers and topics the reader follows already. */
	following: number;
	onShow: () => void;
}) {
	const [items, setItems] = useState<FollowSuggestion[] | null>(null);
	const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

	useEffect(() => {
		let live = true;
		const show = (found: FollowSuggestion[]) => {
			if (live) {
				setItems(found);
			}
		};
		apiGet<{ items: FollowSuggestion[] }>(SUGGESTIONS_PATH).then(
			(answer) => show(answer.items),
			// Without suggestions the way to the publishers still stands.
			() => show([])
		);
		return () => {
			live = false;
		};
	}, []);

	const change = useCallback((path: string, followed: boolean) => {
		setPicked((current) => {
			if (current.has(path) === followed) {
				return current;
			}
			const next = new Set(current);
			if (followed) {
				next.add(path);
			} else {
				next.delete(path);
			}
			return next;
		});
	}, []);

	if (items === null) {
		return <FeedSkeleton label="Loading what to follow" rows={4} />;
	}
	const none = following === 0 && picked.size === 0;
	return (
		<section className="un-arrive space-y-2">
			<EmptyState
				action={
					items.length > 0 ? (
						<button
							aria-busy={busy}
							className={PRIMARY_ACTION}
							disabled={none || busy}
							onClick={onShow}
							type="button"
						>
							Show my feed
						</button>
					) : (
						<Link className={SECONDARY_ACTION} href="/publishers">
							Browse publishers
						</Link>
					)
				}
				className="border-0 bg-frame"
				description={
					following === 0
						? "New posts, tools and news from them show here, newest first."
						: "What you follow has no posts, tools or news yet."
				}
				icon={<UserPlus aria-hidden="true" className="size-5" />}
				title={
					following === 0
						? "Follow people, publishers and topics"
						: "Nothing here yet"
				}
			/>
			{failed && (
				<p
					className="py-1 text-center text-[13.5px] text-foreground/60"
					role="alert"
				>
					Could not load your feed. Try again.
				</p>
			)}
			{items.length > 0 && (
				<ul aria-label="What to follow" className="space-y-2">
					{items.map((item) => (
						<SuggestionRow
							item={item}
							key={`${item.kind}:${item.key}`}
							onChange={change}
						/>
					))}
				</ul>
			)}
		</section>
	);
}
