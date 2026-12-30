import { Skeleton } from "@updatenight/ui/components/skeleton";

/** The Insights page while its numbers load, in the same places. */
export function InsightsLoading() {
	return (
		<div aria-busy="true">
			<span className="sr-only" role="status">
				Loading insights
			</span>
			<div aria-hidden="true">
				<Skeleton className="h-9 w-48" />
				<Skeleton className="mt-3 h-5 w-72 max-w-full" />
				<div className="mt-6 flex flex-wrap gap-1.5">
					{["7", "30", "90", "all"].map((range) => (
						<Skeleton className="h-9 w-20 rounded-full" key={range} />
					))}
				</div>
				<Skeleton className="mt-6 h-6 w-full max-w-2xl" />
				<Skeleton className="mt-5 h-96 w-full rounded-2xl" />
				<Skeleton className="mt-10 h-72 w-full rounded-2xl" />
			</div>
		</div>
	);
}
