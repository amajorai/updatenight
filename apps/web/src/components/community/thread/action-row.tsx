"use client";

import type { CommunityPost } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import type { ComponentProps, MouseEvent, ReactNode, Ref } from "react";
import { postStatsPath } from "@/src/lib/follows";
import { useCountsOnScreen } from "@/src/lib/live-counts";
import { postReplyCounts, useLiveState } from "@/src/lib/live-state";
import { HeartButton } from "../reactions/heart-button";
import { ItemSaveButton } from "./item-save-button";
import {
	PostShareButton,
	ReplyLink,
	ROW_ACTIONS,
	ViewCount,
} from "./post-actions";

type Heart = ComponentProps<typeof HeartButton>;

/**
 * The buttons under everything people can like: like, comment, send and save,
 * always in this order and never on two lines. The button for reactions
 * follows, then what there is to read (`facts`), on a line of its own on a
 * phone.
 */
export function ActionRow({
	className,
	comment,
	facts,
	like,
	reactions = null,
	ref,
	save,
	send,
}: {
	className?: string;
	comment: ReactNode;
	facts?: ReactNode;
	like: Heart["like"];
	reactions?: Heart["reactions"];
	ref?: Ref<HTMLDivElement>;
	save: ReactNode;
	/** Left out when the thing has no page to send. */
	send?: ReactNode;
}) {
	return (
		// Over a row's own link, so the buttons take their own taps; with the
		// share menu open, over the reply bar and the tab bar too.
		<div
			className={cn(
				"relative z-[1] has-[details[open]]:z-50",
				ROW_ACTIONS,
				className
			)}
			data-action-row=""
			ref={ref}
		>
			<HeartButton like={like} reactions={reactions}>
				{comment}
				{send}
				{save}
			</HeartButton>
			{facts}
		</div>
	);
}

/** The noun in the names of the buttons under a post. */
function nounOf(post: CommunityPost): "article" | "post" | "reply" {
	if (post.article) {
		return "article";
	}
	return post.type === "reply" ? "reply" : "post";
}

/**
 * The action row of a post, a reply or an article, the same in the feed, in
 * a thread, on a profile and on the article's page.
 */
export function PostActionRow({
	authenticated,
	className,
	kind,
	like,
	mine,
	onReply,
	post,
	reactions,
	replyHref,
	returnTo,
}: {
	authenticated: boolean;
	className?: string;
	/** What kind of post it is, said at the end of the row. */
	kind?: string;
	like: Heart["like"];
	/** The reader's own post: its view count opens the post's stats. */
	mine: boolean;
	onReply?: (event: MouseEvent<HTMLAnchorElement>) => void;
	post: CommunityPost;
	reactions: Heart["reactions"];
	/** Where the comment button goes. */
	replyHref: string;
	/** Where a visitor comes back to after signing in to save. */
	returnTo: string;
}) {
	const replyCount = useLiveState(postReplyCounts, post.id) ?? post.replyCount;
	const onScreen = useCountsOnScreen(`post:${post.id}`);
	const seen = mine || Boolean(post.viewCount);
	return (
		<ActionRow
			className={className}
			comment={
				<ReplyLink count={replyCount} href={replyHref} onOpen={onReply} />
			}
			facts={
				(seen || kind) && (
					<div className="flex items-center max-sm:basis-full sm:grow">
						<ViewCount
							count={post.viewCount}
							statsHref={mine ? postStatsPath(post.id) : undefined}
						/>
						{kind && (
							<span
								className={cn(
									"text-[12.5px] text-foreground/60 sm:ml-auto",
									// In line with the first icon while it starts the line.
									seen
										? "max-sm:ml-1"
										: "max-sm:ml-2 pointer-coarse:max-sm:ml-3"
								)}
							>
								{kind}
							</span>
						)}
					</div>
				)
			}
			like={like}
			reactions={reactions}
			ref={onScreen}
			save={
				<ItemSaveButton
					authenticated={authenticated}
					id={post.id}
					noun={nounOf(post)}
					returnTo={returnTo}
					type="post"
				/>
			}
			send={<PostShareButton post={post} />}
		/>
	);
}
