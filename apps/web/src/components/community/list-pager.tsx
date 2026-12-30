import { SearchX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { listHref } from "@/src/lib/list-pages";

type Filters = Record<string, string | undefined>;

/** The way to the previous and the next page; nothing for a single page. */
export function ListPager({
	filters,
	page,
	pages,
	path,
}: {
	filters: Filters;
	page: number;
	pages: number;
	path: string;
}) {
	if (pages < 2) {
		return null;
	}
	return (
		<nav
			aria-label="Pages"
			className="mt-8 flex items-center justify-between gap-3"
		>
			{page > 1 ? (
				<Link
					className={pillClass(false)}
					href={listHref(path, filters, page - 1)}
				>
					Previous
				</Link>
			) : (
				<span />
			)}
			<span className="text-[13.5px] text-foreground/60 tabular-nums">
				Page {page} of {pages}
			</span>
			{page < pages ? (
				<Link
					className={pillClass(false)}
					href={listHref(path, filters, page + 1)}
				>
					Next
				</Link>
			) : (
				<span />
			)}
		</nav>
	);
}

/**
 * Why a page of a list is empty: it is past the end, or nothing fits the
 * filters. `children` is for a list that has nothing in it at all.
 */
export function NothingListed({
	children,
	filters,
	noun,
	path,
	total,
}: {
	children: ReactNode;
	filters: Filters;
	/** What the list holds, as "projects". */
	noun: string;
	path: string;
	total: number;
}) {
	if (total > 0) {
		return (
			<EmptyState
				actionHref={listHref(path, filters)}
				actionLabel="Go to the first page"
				description="The list is shorter than this page number."
				icon={SearchX}
				title="Nothing on this page"
			/>
		);
	}
	if (Object.values(filters).some(Boolean)) {
		return (
			<EmptyState
				actionHref={path}
				actionLabel="Clear the filters"
				description="Try fewer filters or another word."
				icon={SearchX}
				title={`No ${noun} fit these filters`}
			/>
		);
	}
	return children;
}
