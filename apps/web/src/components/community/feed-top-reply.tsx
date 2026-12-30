import type { CommunityPost } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { Heart } from "lucide-react";
import Link from "next/link";
import { TimeAgo } from "@/src/components/time-ago";
import { compactCount } from "@/src/lib/home-rail-data";
import { postExcerpt } from "./thread/thread-model";

/**
 * The one reply a feed row shows under its post, joined to the post's
 * picture by the thread line: a small picture, the name, the time and two
 * lines of the words, with its likes when it has any. The whole of it is
 * one link to the post's page; it is not a second like button.
 */
export function FeedTopReply({
	href,
	reply,
}: {
	href: string;
	reply: CommunityPost;
}) {
	return (
		<Link
			aria-label={`Reply by ${reply.author.name}: ${postExcerpt(reply.body, 80)}. Open the thread`}
			className="group/top relative z-[1] mt-1.5 flex gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
			data-top-reply=""
			href={href}
		>
			<span className="flex w-10 shrink-0 justify-center pt-0.5">
				<UserAvatar className="size-7" name={reply.author.name} />
			</span>
			<span className="min-w-0 flex-1">
				<span className="flex min-w-0 items-center gap-1.5 text-[14px] leading-5">
					<span className="truncate font-semibold text-foreground">
						{reply.author.name}
					</span>
					<span aria-hidden="true" className="text-foreground/30">
						·
					</span>
					<TimeAgo
						className="shrink-0 text-[13px] text-foreground/60"
						value={reply.createdAt}
					/>
					{reply.likeCount > 0 && (
						<span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[12.5px] text-foreground/60 tabular-nums">
							<Heart aria-hidden="true" className="size-3.5" />
							{compactCount(reply.likeCount)}
						</span>
					)}
				</span>
				<span className="mt-0.5 line-clamp-2 block text-[14.5px] text-foreground/70 leading-[1.45] transition-colors group-hover/top:text-foreground">
					{postExcerpt(reply.body, 280)}
				</span>
			</span>
		</Link>
	);
}
