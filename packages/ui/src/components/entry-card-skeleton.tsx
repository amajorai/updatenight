import { cn } from "../lib/utils";
import type { EntryCardLayout } from "./entry-card";
import { Skeleton } from "./skeleton";

interface EntryCardSkeletonProps {
	className?: string;
	layout?: EntryCardLayout;
}

/** Loading placeholder with the shape of `EntryCard`. */
export function EntryCardSkeleton({
	className,
	layout = "grid",
}: EntryCardSkeletonProps) {
	if (layout === "row" || layout === "compact") {
		return (
			<div
				aria-hidden="true"
				className={cn(
					"flex items-center gap-3 rounded-xl border border-border bg-card p-2 sm:gap-4",
					className
				)}
			>
				{layout === "row" && (
					<Skeleton className="aspect-video w-24 shrink-0 rounded-lg sm:w-32" />
				)}
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<Skeleton className="h-4 w-1/3 rounded-md" />
					{layout === "row" && <Skeleton className="h-3 w-5/6 rounded-md" />}
					<div className="flex gap-1.5">
						<Skeleton className="h-5 w-12 rounded-full" />
						<Skeleton className="h-5 w-16 rounded-full" />
					</div>
				</div>
			</div>
		);
	}

	return (
		<div
			aria-hidden="true"
			className={cn(
				"flex flex-col rounded-xl border border-border bg-card",
				className
			)}
		>
			<Skeleton className="m-1.5 mb-0 aspect-video rounded-lg" />
			<div className="flex flex-col gap-2 p-3 pt-2.5">
				<Skeleton className="mt-1 h-4 w-1/2 rounded-md" />
				<Skeleton className="h-3 w-full rounded-md" />
				<Skeleton className="h-3 w-3/4 rounded-md" />
				<div className="flex gap-1.5 pt-1">
					<Skeleton className="h-5 w-12 rounded-full" />
					<Skeleton className="h-5 w-16 rounded-full" />
				</div>
			</div>
		</div>
	);
}
