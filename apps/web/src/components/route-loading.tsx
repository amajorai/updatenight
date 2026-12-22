import { Skeleton } from "@updatenight/ui/components/skeleton";
import { PageShell, type PageShellWidth } from "./page-shell";

function HeaderSkeleton() {
	return (
		<div className="mb-8 flex flex-col gap-2">
			<Skeleton className="h-6 w-40" />
			<Skeleton className="h-6 w-full max-w-md" />
		</div>
	);
}

export function CardSkeleton() {
	return (
		<div className="flex flex-col gap-3">
			<Skeleton className="aspect-video w-full rounded-xl" />
			<Skeleton className="h-4 w-1/2" />
			<Skeleton className="h-3 w-5/6" />
		</div>
	);
}

/** Loading state for catalog listings: heading plus a grid of cards. */
export function GridLoading({ count = 6 }: { count?: number }) {
	return (
		<PageShell>
			<span className="sr-only" role="status">
				Loading
			</span>
			<HeaderSkeleton />
			<div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
				{Array.from({ length: count }, (_, i) => `card-${i}`).map((id) => (
					<CardSkeleton key={id} />
				))}
			</div>
		</PageShell>
	);
}

/** Loading state for text lists such as news. */
export function ListLoading({
	rows = 6,
	width = "narrow",
}: {
	rows?: number;
	width?: PageShellWidth;
}) {
	return (
		<PageShell width={width}>
			<span className="sr-only" role="status">
				Loading
			</span>
			<HeaderSkeleton />
			<div className="flex flex-col divide-y divide-border">
				{Array.from({ length: rows }, (_, i) => `row-${i}`).map((id) => (
					<div className="flex flex-col gap-2 py-4" key={id}>
						<Skeleton className="h-4 w-3/4" />
						<Skeleton className="h-3 w-full" />
						<Skeleton className="h-3 w-24" />
					</div>
				))}
			</div>
		</PageShell>
	);
}

/** Generic loading state for any page without its own `loading.tsx`. */
export function PageLoading() {
	return (
		<PageShell>
			<span className="sr-only" role="status">
				Loading
			</span>
			<HeaderSkeleton />
			<div className="flex flex-col gap-3">
				<Skeleton className="h-4 w-full max-w-2xl" />
				<Skeleton className="h-4 w-5/6 max-w-xl" />
				<Skeleton className="h-4 w-2/3 max-w-lg" />
			</div>
		</PageShell>
	);
}

/** Loading state for an entry, library, component or publisher page. */
export function DetailLoading() {
	return (
		<PageShell>
			<span className="sr-only" role="status">
				Loading
			</span>
			<Skeleton className="mb-6 h-4 w-16" />
			<HeaderSkeleton />
			<div className="mb-6 flex gap-2">
				<Skeleton className="h-8 w-24 rounded-full" />
				<Skeleton className="h-8 w-20 rounded-full" />
				<Skeleton className="h-8 w-16 rounded-full" />
			</div>
			<Skeleton className="aspect-video w-full max-w-3xl rounded-xl" />
		</PageShell>
	);
}
