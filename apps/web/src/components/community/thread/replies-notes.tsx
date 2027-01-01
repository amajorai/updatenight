import type { ReplyFilter } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { MORE } from "./reply-row";

const NOTE = "text-[14px] text-foreground/60";

/** In place of the list: a filter with no reply behind it. */
export function NoReplies({ show }: { show: ReplyFilter }) {
	return (
		<p className={NOTE} role="status">
			{show === "following"
				? "No replies from people you follow yet."
				: "No replies from the author yet."}
		</p>
	);
}

/** In place of the list: the replies of another view did not load. */
export function RepliesFailed({
	onRetry,
	show,
}: {
	onRetry: () => void;
	show: ReplyFilter;
}) {
	return (
		<div role="alert">
			<p className={NOTE}>
				{show === "all"
					? "Could not sort the replies."
					: "Could not filter the replies."}
			</p>
			<button className={cn(MORE, "mt-2")} onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}
