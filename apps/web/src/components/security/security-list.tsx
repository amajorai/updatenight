import type { PageResult } from "@updatenight/types";
import type { PublicSecurityAdvisory } from "@updatenight/types/security-advisories";
import { SearchX, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	pillClass,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	hasSecurityFilters,
	SECURITY_PATH,
	type SecurityFilters,
	securityHref,
	securityPages,
} from "@/src/lib/security";
import { SecurityCard } from "./security-card";

/** What the list says when it holds nothing, and what to do next. */
function NoAdvisories({
	filters,
	total,
}: {
	filters: SecurityFilters;
	total: number;
}) {
	if (total > 0) {
		return (
			<EmptyState
				actionHref={securityHref(filters)}
				actionLabel="Go to the first page"
				description="The list is shorter than this page number."
				icon={SearchX}
				title="Nothing on this page"
			/>
		);
	}
	if (hasSecurityFilters(filters)) {
		return (
			<EmptyState
				actionHref={SECURITY_PATH}
				actionLabel="Clear the filters"
				description="Try fewer filters or another word."
				icon={SearchX}
				title="No incidents fit these filters"
			/>
		);
	}
	return (
		<EmptyState
			actionHref="/directory"
			actionLabel="Open the directory"
			description="We have not collected any security advisories yet. This does not mean that there are none."
			icon={ShieldCheck}
			title="Nothing here yet"
		/>
	);
}

function SecurityPager({
	filters,
	pages,
}: {
	filters: SecurityFilters;
	pages: number;
}) {
	const { page } = filters;
	return (
		<nav
			aria-label="Pages"
			className="mt-6 flex items-center justify-between gap-3"
		>
			{page > 1 ? (
				<Link
					className={pillClass(false)}
					href={securityHref(filters, { page: page - 1 })}
				>
					Newer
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
					href={securityHref(filters, { page: page + 1 })}
				>
					Older
				</Link>
			) : (
				<span />
			)}
		</nav>
	);
}

/** One page of the advisories, newest first, with the filters applied. */
export function SecurityList({
	filters,
	result,
}: {
	filters: SecurityFilters;
	result: PageResult<PublicSecurityAdvisory>;
}) {
	const pages = securityPages(result.total, result.limit);
	return (
		<section aria-labelledby="security-list" className="mt-10">
			<div className="flex items-baseline justify-between gap-3">
				<h2 className={SECTION_TITLE} id="security-list">
					{hasSecurityFilters(filters)
						? "Incidents that fit your filters"
						: "Newest first"}
				</h2>
				<span className="text-[13px] text-foreground/60 tabular-nums">
					{result.total} {result.total === 1 ? "incident" : "incidents"}
				</span>
			</div>
			{result.items.length > 0 ? (
				<>
					<ul className="mt-4 space-y-3">
						{result.items.map((advisory) => (
							<li key={advisory.id}>
								<SecurityCard advisory={advisory} />
							</li>
						))}
					</ul>
					{pages > 1 && <SecurityPager filters={filters} pages={pages} />}
				</>
			) : (
				<div className="mt-4">
					<NoAdvisories filters={filters} total={result.total} />
				</div>
			)}
		</section>
	);
}
