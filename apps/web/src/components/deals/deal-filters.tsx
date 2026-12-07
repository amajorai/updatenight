import type { DealKind } from "@updatenight/types/deals";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import {
	type CampaignView,
	DEAL_KIND_LABELS,
	dealsHref,
	type DealFilters as Filters,
} from "@/src/lib/deals";
import { CATEGORY_LABELS, categoryLabel } from "./countries";

function chip(active: boolean) {
	return cn(
		"inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
		active
			? "bg-foreground font-medium text-background"
			: "bg-foreground/[0.06] text-foreground/70 hover:text-foreground"
	);
}

const ROW =
	"-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0";

/**
 * Campaign, kind and category chips. Each chip is a link to the matching
 * /deals URL, so the server renders the list and the URL can be shared. A
 * new filter starts again at the first page. The country has its own
 * picker (CountryPicker).
 */
export function DealFilters({
	campaign,
	campaigns,
	categories,
	filters,
	kinds,
}: {
	/** Slug of the campaign shown now. */
	campaign: string;
	campaigns: readonly CampaignView[];
	/** Category slugs seen in the loaded deals. */
	categories: readonly string[];
	filters: Filters;
	kinds: readonly DealKind[];
}) {
	const href = (change: Partial<Filters>) =>
		dealsHref({ ...filters, ...change, cursor: undefined });

	// The Designer's fixed categories first, then any other the deals use.
	const known = Object.keys(CATEGORY_LABELS);
	const slugs = [
		...new Set([
			...known,
			...[...categories, ...(filters.category ? [filters.category] : [])]
				.filter((slug) => !known.includes(slug))
				.sort(),
		]),
	];

	return (
		<div className="flex flex-col gap-3">
			{campaigns.length > 1 && (
				<nav aria-label="Campaign" className={ROW}>
					{campaigns.map((item) => (
						<Link
							aria-current={item.slug === campaign ? "page" : undefined}
							className={chip(item.slug === campaign)}
							href={dealsHref({
								campaign: item.slug,
								country: filters.country,
							})}
							key={item._id}
						>
							{item.name}
							{item.status === "upcoming" && (
								<span
									className={cn(
										"text-[12px]",
										item.slug === campaign
											? "text-background/60"
											: "text-foreground/40"
									)}
								>
									Upcoming
								</span>
							)}
						</Link>
					))}
				</nav>
			)}
			{kinds.length > 1 && (
				<nav aria-label="Kind" className={ROW}>
					<Link
						aria-current={filters.kind ? undefined : "page"}
						className={chip(!filters.kind)}
						href={href({ kind: undefined })}
						scroll={false}
					>
						Software and shops
					</Link>
					{kinds.map((kind) => (
						<Link
							aria-current={filters.kind === kind ? "page" : undefined}
							className={chip(filters.kind === kind)}
							href={href({ kind })}
							key={kind}
							scroll={false}
						>
							{DEAL_KIND_LABELS[kind]}
						</Link>
					))}
				</nav>
			)}
			<nav aria-label="Categories" className={ROW}>
				<Link
					aria-current={filters.category ? undefined : "page"}
					className={chip(!filters.category)}
					href={href({ category: undefined })}
					scroll={false}
				>
					All deals
				</Link>
				{slugs.map((slug) => (
					<Link
						aria-current={filters.category === slug ? "page" : undefined}
						className={chip(filters.category === slug)}
						href={href({ category: slug })}
						key={slug}
						scroll={false}
					>
						{categoryLabel(slug)}
					</Link>
				))}
			</nav>
		</div>
	);
}
