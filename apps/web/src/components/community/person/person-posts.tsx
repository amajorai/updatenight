"use client";

import type { CommunityPost } from "@updatenight/types";
import Link from "next/link";
import { ArticleCard } from "@/src/components/articles/article-card";
import { HideDeleted } from "@/src/components/community/hide-deleted";
import { PostMedia } from "@/src/components/community/photo-grid/post-media";
import { PostBody } from "@/src/components/community/post-body";
import { ReactionChips } from "@/src/components/community/reactions/reaction-chips";
import { usePostReactions } from "@/src/components/community/reactions/use-post-reactions";
import { PostActionRow } from "@/src/components/community/thread/action-row";
import { HeldNote } from "@/src/components/community/thread/held-note";
import { usePostLike } from "@/src/components/community/thread/post-actions";
import { RULED } from "@/src/components/gallery/gallery-classes";
import { TimeAgo } from "@/src/components/time-ago";
import { postPagePath } from "@/src/lib/articles";
import { isOwnHandle, useOwnHandle } from "@/src/lib/own-handle";
import { ShowMore } from "./show-more";
import { usePersonRows } from "./use-person-rows";

/** One post of the list. A held one waits for a check, so it has no buttons. */
function PersonPost({
	post,
	returnTo,
	signedIn,
}: {
	post: CommunityPost;
	returnTo: string;
	signedIn: boolean;
}) {
	const like = usePostLike(post, signedIn, returnTo);
	const reactions = usePostReactions(post, signedIn, returnTo, like.likeOnce);
	const mine = isOwnHandle(useOwnHandle(), post.author.handle);
	const path = postPagePath(post);
	return (
		<li className="px-5 py-4">
			<HeldNote className="mb-3" post={post} />
			<p className="mb-1 text-[12.5px] text-foreground/60">
				<Link className="hover:underline" href={path}>
					<TimeAgo className="cursor-pointer" value={post.createdAt} />
				</Link>
			</p>
			{post.article ? (
				<ArticleCard article={post.article} id={post.id} />
			) : (
				<>
					<PostMedia
						author={post.author.name}
						body={post.body}
						photos={post.attachments}
					/>
					<PostBody
						body={post.body}
						className="text-[14.5px] text-foreground/80 [&_blockquote]:bg-frame"
					/>
				</>
			)}
			{!post.held && (
				<>
					<PostActionRow
						authenticated={signedIn}
						like={like}
						mine={mine}
						post={post}
						reactions={reactions}
						replyHref={path}
						returnTo={returnTo}
					/>
					<ReactionChips reactions={reactions} />
				</>
			)}
		</li>
	);
}

/**
 * A person's posts or articles, newest first, each with its photos and the
 * same buttons as in the feed. `total` is the count on the tab; Show more brings the rest.
 */
export function PersonPosts({
	handle,
	list,
	posts: first,
	signedIn,
	total,
}: {
	handle: string;
	list: "articles" | "posts";
	posts: CommunityPost[];
	signedIn: boolean;
	total: number;
}) {
	const { end, rows: posts } = usePersonRows({ first, handle, list, total });
	const returnTo = `/people/${handle}`;
	return (
		<>
			<ol className={`${RULED} divide-y divide-border`}>
				{posts.map((post) => (
					<HideDeleted key={post.id} postId={post.id}>
						<PersonPost post={post} returnTo={returnTo} signedIn={signedIn} />
					</HideDeleted>
				))}
			</ol>
			<ShowMore {...end} />
		</>
	);
}
