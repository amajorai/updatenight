"use client";

import type { CommunityPost } from "@updatenight/types";
import Link from "next/link";
import { ArticleCard } from "@/src/components/articles/article-card";
import { HideDeleted } from "@/src/components/community/hide-deleted";
import { PostMedia } from "@/src/components/community/photo-grid/post-media";
import { PostBody } from "@/src/components/community/post-body";
import { HeldNote } from "@/src/components/community/thread/held-note";
import { RULED } from "@/src/components/gallery/gallery-classes";
import { TimeAgo } from "@/src/components/time-ago";
import { postPagePath } from "@/src/lib/articles";
import { ShowMore } from "./show-more";
import { usePersonRows } from "./use-person-rows";

/**
 * A person's posts or articles, newest first, each with its photos, likes
 * and replies. `total` is the count on the tab; Show more brings the rest.
 */
export function PersonPosts({
	handle,
	list,
	posts: first,
	total,
}: {
	handle: string;
	list: "articles" | "posts";
	posts: CommunityPost[];
	total: number;
}) {
	const { end, rows: posts } = usePersonRows({ first, handle, list, total });
	return (
		<>
			<ol className={`${RULED} divide-y divide-border`}>
				{posts.map((post) => (
					<HideDeleted key={post.id} postId={post.id}>
						<li className="px-5 py-4">
							<HeldNote className="mb-3" post={post} />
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
							<p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-foreground/60">
								<Link className="hover:underline" href={postPagePath(post)}>
									<TimeAgo className="cursor-pointer" value={post.createdAt} />
								</Link>
								{!post.held && (
									<>
										<span aria-hidden="true">·</span>
										<span>
											{post.likeCount} {post.likeCount === 1 ? "like" : "likes"}
										</span>
									</>
								)}
								{!post.held && post.replyCount > 0 && (
									<>
										<span aria-hidden="true">·</span>
										<Link className="hover:underline" href={postPagePath(post)}>
											{post.replyCount}{" "}
											{post.replyCount === 1 ? "reply" : "replies"}
										</Link>
									</>
								)}
							</p>
						</li>
					</HideDeleted>
				))}
			</ol>
			<ShowMore {...end} />
		</>
	);
}
