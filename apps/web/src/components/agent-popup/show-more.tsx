import { Spinner } from "@updatenight/ui/components/spinner";
import { cn } from "@updatenight/ui/lib/utils";
import { pill } from "./approve-card";

/** What this reads of an infinite query. */
interface MoreQuery {
	fetchNextPage: () => unknown;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	isFetchNextPageError: boolean;
}

/**
 * The button under a long list. When the next page fails, the rows stay and
 * the reason stands over the button, which then tries again.
 */
export function ShowMore({
	failed,
	query,
}: {
	/** What to say when the next page did not load. */
	failed: string;
	query: MoreQuery;
}) {
	if (!query.hasNextPage) {
		return null;
	}
	const again = query.isFetchNextPageError && !query.isFetchingNextPage;
	return (
		<div className="flex flex-col items-center gap-2 pt-3">
			{again ? (
				<p className="text-[13px] text-muted-foreground" role="alert">
					{failed}
				</p>
			) : null}
			<button
				className={cn(pill, "h-9 bg-muted text-foreground hover:bg-muted/70")}
				disabled={query.isFetchingNextPage}
				onClick={() => query.fetchNextPage()}
				type="button"
			>
				{query.isFetchingNextPage ? <Spinner /> : null}
				{again ? "Try again" : "Show more"}
			</button>
		</div>
	);
}
