"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { apiGet } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { EmptyState } from "./empty-state";
import { ReadingList } from "./feed-reading/reading-list";
import { FollowingStart } from "./following-start";
import { type ApiMixedItem, toMixedItems } from "./mixed-items";
import { PagedFeed } from "./paged-feed";
import { loginHref } from "./thread/thread-model";
import { type PagedRows, usePagedFeed } from "./use-paged-feed";

/** What Following had loaded, kept for Back to the feed. */
export type FollowingKept = PagedRows<string>;

const PAGE = 20;

const followingPath = (after: string) =>
	`/api/feed/following?limit=${PAGE}${after ? `&after=${after}` : ""}`;

/**
 * The Following tab: the posts, tools and news of the people, publishers and
 * topics the reader follows, newest first. With none of those yet it suggests
 * what to follow. Newsletter issues stand in Recent and For you, not here: they
 * come from the site and nobody follows them.
 */
export function FollowingFeed({
	authenticated,
	initial,
}: {
	authenticated: boolean;
	/** The rows it had when the reader left the feed, brought back by Back. */
	initial?: FollowingKept;
}) {
	const [following, setFollowing] = useState(0);
	const [signedOut, setSignedOut] = useState(false);
	const feed = usePagedFeed<string>({
		first: "",
		initial,
		load: async (after) => {
			try {
				const answer = await apiGet<{
					following: number;
					items: ApiMixedItem[];
					next: string | null;
				}>(followingPath(after));
				setFollowing(answer.following);
				return { items: toMixedItems(answer.items), next: answer.next };
			} catch (error) {
				if (error instanceof ApiError && error.status === 401) {
					setSignedOut(true);
					return null;
				}
				throw error;
			}
		},
		part: "following",
	});
	if (signedOut) {
		return (
			<EmptyState
				actionHref={loginHref("/?sort=following")}
				actionLabel="Sign in"
				description="Posts, tools and news from the people, publishers and topics you follow show here."
				icon={UserPlus}
				title="Sign in to see who you follow"
			/>
		);
	}
	return (
		<ReadingList
			authenticated={authenticated}
			done={feed.done}
			items={feed.items}
			loadMore={feed.loadMore}
			status={feed.status}
			tab="following"
		>
			<PagedFeed
				authenticated={authenticated}
				empty={
					<FollowingStart
						busy={feed.status === "loading"}
						failed={feed.status === "error"}
						following={following}
						onShow={feed.restart}
					/>
				}
				feed={feed}
				loadingLabel="Loading who you follow"
			/>
		</ReadingList>
	);
}
