import type { CommunityPost } from "@updatenight/types";
import Link from "next/link";
import { HideDeleted } from "@/src/components/community/hide-deleted";
import { PostBody } from "@/src/components/community/post-body";
import { postPath } from "@/src/components/community/thread/thread-model";
import { RULED } from "@/src/components/gallery/gallery-classes";
import { TimeAgo } from "@/src/components/time-ago";

/** A person's posts, newest first, each with its likes and replies. */
export function PersonPosts({ posts }: { posts: CommunityPost[] }) {
	return (
		<ol className={`${RULED} divide-y divide-border`}>
			{posts.map((post) => (
				<HideDeleted key={post.id} postId={post.id}>
					<li className="px-5 py-4">
						<PostBody
							body={post.body}
							className="text-[14.5px] text-foreground/80 [&_blockquote]:bg-frame"
						/>
						<p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-foreground/45">
							<Link className="hover:underline" href={postPath(post.id)}>
								<TimeAgo className="cursor-pointer" value={post.createdAt} />
							</Link>
							<span aria-hidden="true">·</span>
							<span>
								{post.likeCount} {post.likeCount === 1 ? "like" : "likes"}
							</span>
							{post.replyCount > 0 && (
								<>
									<span aria-hidden="true">·</span>
									<Link className="hover:underline" href={postPath(post.id)}>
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
	);
}
