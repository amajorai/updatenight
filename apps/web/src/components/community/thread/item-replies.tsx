import type { ItemRepliesResult, ReplyTargetType } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { ErrorState } from "@/src/components/error-state";
import { isNotFoundError } from "@/src/lib/api-error";
import { serverFetch } from "@/src/lib/server-api";
import { getThreadViewer } from "@/src/lib/thread-viewer";
import { ArriveAt } from "./arrive-at";
import { REPLIES_ID } from "./thread-model";
import { ThreadReplies } from "./thread-replies";

/** Null when the item has no page, "failed" when the replies did not load. */
async function fetchReplies(
	itemType: ReplyTargetType,
	id: string
): Promise<ItemRepliesResult | "failed" | null> {
	try {
		return await serverFetch<ItemRepliesResult>(
			`/api/community/items/${itemType}/${encodeURIComponent(id)}/replies`
		);
	} catch (error) {
		return isNotFoundError(error) ? null : "failed";
	}
}

/**
 * The replies under a news story or a catalog entry, on its page: the same
 * heading, Top / Newest, list and reply box as under a post.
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
	if (result === "failed") {
		return (
			<section
				aria-label="Replies"
				className={cn("max-w-[680px] scroll-mt-24", className)}
				id={REPLIES_ID}
			>
				<ErrorState
					description="Check your connection and try again."
					title="Could not load the replies"
				/>
			</section>
		);
	}
	const { item, replies } = result;
	return (
		<section
			aria-labelledby={`${REPLIES_ID}-title`}
			className={cn("max-w-[680px] scroll-mt-24", className)}
			id={REPLIES_ID}
		>
			<ArriveAt id={REPLIES_ID} />
			<ThreadReplies
				count={result.replyCount ?? replies.total}
				headingClassName="mt-0 max-[768px]:mt-0 mb-4 max-[768px]:mb-4"
				initial={replies}
				place={{
					id: item.target.itemId,
					itemType,
					kind: "item",
					label,
				}}
				returnTo={`${item.path}#${REPLIES_ID}`}
				showEmptyHeading
				source={{ id: item.target.itemId, itemType, kind: "item" }}
				viewer={viewer}
			/>
		</section>
	);
}
