import type { ItemRepliesResult, ReplyTargetType } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { serverFetch } from "@/src/lib/server-api";
import { getThreadViewer } from "@/src/lib/thread-viewer";
import { REPLIES_ID } from "./thread-model";
import { ThreadReplies } from "./thread-replies";

async function fetchReplies(
	itemType: ReplyTargetType,
	id: string
): Promise<ItemRepliesResult | null> {
	try {
		return await serverFetch<ItemRepliesResult>(
			`/api/community/items/${itemType}/${encodeURIComponent(id)}/replies`
		);
	} catch {
		return null;
	}
}

/**
 * The replies under a news story or a catalog entry, on its page: the same
 * list and reply box as under a post. With none yet, only the reply box.
 * The feed's reply buttons open the page here. The floating composer
 * sticks to the foot of the screen while the replies are in view.
 */
export async function ItemReplies({
	className,
	id,
	itemType,
	label,
}: {
	className?: string;
	id: string;
	itemType: ReplyTargetType;
	/** The item's name, as the composer says it. */
	label: string;
}) {
	const [result, viewer] = await Promise.all([
		fetchReplies(itemType, id),
		getThreadViewer(),
	]);
	if (!result) {
		return null;
	}
	const { item, replies } = result;
	return (
		<section
			aria-labelledby={`${REPLIES_ID}-title`}
			className={cn("max-w-[680px] scroll-mt-24", className)}
			id={REPLIES_ID}
		>
			<h2
				className="mb-4 flex items-baseline gap-2 font-medium text-[15px] text-foreground tracking-[-0.01em]"
				id={`${REPLIES_ID}-title`}
			>
				Replies
				{replies.total > 0 && (
					<span className="text-foreground/40 tabular-nums">
						{replies.total.toLocaleString("en-SG")}
					</span>
				)}
			</h2>
			<ThreadReplies
				initial={replies}
				place={{
					id: item.target.itemId,
					itemType,
					kind: "item",
					label,
				}}
				returnTo={`${item.path}#${REPLIES_ID}`}
				source={{ id: item.target.itemId, itemType, kind: "item" }}
				viewer={viewer}
			/>
		</section>
	);
}
