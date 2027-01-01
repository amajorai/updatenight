"use client";

import { type FollowTopicRef, followTopicPath } from "@updatenight/types";
import Link from "next/link";
import { FeedEntryCard } from "./feed-entry-card";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import type { SingleItem } from "./mixed-items";

/**
 * "From #ai-agents" above a row of Following, in line with its words. It
 * stands over the row's own link and opens the topic.
 */
export function FromTopic({ topic }: { topic: FollowTopicRef }) {
	return (
		<p className="relative z-10 -mb-3 truncate pt-2 pr-4 pl-[68px] text-[13px] text-foreground/60 sm:pl-[72px]">
			From{" "}
			<Link
				className="inline-block py-1 font-medium text-foreground/75 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline"
				href={followTopicPath(topic.kind, topic.key)}
			>
				{topic.name}
			</Link>
		</p>
	);
}

function ItemCard({
	authenticated,
	item,
}: {
	authenticated: boolean;
	item: SingleItem;
}) {
	if (item.kind === "entry") {
		return (
			<FeedEntryCard
				authenticated={authenticated}
				entry={item.entry}
				surface="feed"
			/>
		);
	}
	if (item.kind === "news") {
		return (
			<FeedNewsCard
				authenticated={authenticated}
				story={item.story}
				surface="feed"
			/>
		);
	}
	return (
		<FeedPostCard
			authenticated={authenticated}
			initialPost={item.post}
			surface="feed"
		/>
	);
}

/** One tool, story or post as its own kind of card. */
export function MixedRow({
	authenticated,
	item,
}: {
	authenticated: boolean;
	item: SingleItem;
}) {
	const card = <ItemCard authenticated={authenticated} item={item} />;
	if (!item.from) {
		return card;
	}
	return (
		// A card the reader hides leaves nothing, and its line goes with it.
		<div className="hidden has-[article]:block">
			<FromTopic topic={item.from} />
			{card}
		</div>
	);
}
