import { cn } from "../lib/utils";
import { Skeleton } from "./skeleton";

interface EntryCardSkeletonProps {
	className?: string;
}

export function EntryCardSkeleton({ className }: EntryCardSkeletonProps) {
	return (
		<div className={cn("rounded-md bg-foreground/5 p-4", className)}>
			<div className="mb-2 flex items-start justify-between gap-2">
				<Skeleton className="h-4 w-32" />
				<Skeleton className="h-4 w-16" />
			</div>
			<Skeleton className="mb-1 h-3 w-full" />
			<Skeleton className="mb-3 h-3 w-3/4" />
			<div className="flex gap-1">
				<Skeleton className="h-4 w-16" />
				<Skeleton className="h-4 w-20" />
			</div>
		</div>
	);
}
