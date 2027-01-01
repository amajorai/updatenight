import {
	alternativesPath,
	categoryLandingPath,
	type LandingKind,
} from "@updatenight/types/landings";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ChipRow } from "@/src/components/directory/chip-row";
import {
	PANEL_HOVER,
	pillClass,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import { type ApiEntry, toEntry } from "@/src/lib/directory-entries";
import { categoryHref, kindListingPath } from "@/src/lib/kind-path";
import {
	type AlternativesData,
	alternativesJsonLd,
	buildAlternativesIntro,
	buildCategoryIntro,
	type CategoryLandingData,
	categoryChipHref,
	categoryLandingJsonLd,
	categoryLandingTitle,
	LANDING_LABELS,
	type LandingEntry,
	landingEntryPath,
	pricingLabel,
	sourceLabel,
} from "@/src/lib/seo/landings";

/**
 * Server-rendered bodies of the programmatic landing pages, in the look of
 * the directory: the same heading, pills and cards. Every link is a plain
 * anchor in the HTML, so crawlers follow them without running scripts.
 */

/** The grid of the directory, so a landing page reads as one of its views. */
export const LANDING_GRID =
	"grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/** A row of pills that scrolls sideways on a phone and wraps from there. */
const PILL_ROW =
	"-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0";

const SMALL_PILL = "h-8 px-3.5 text-[13px]";

const COUNT_LINE = "text-[13.5px] text-foreground/60 tabular-nums";

function Breadcrumbs({ items }: { items: { href?: string; name: string }[] }) {
	return (
		<nav aria-label="Breadcrumb" className="text-[13.5px] text-foreground/60">
			<ol className="flex flex-wrap items-center gap-1">
				{items.map((item, index) => (
					<li className="flex min-w-0 items-center gap-1" key={item.name}>
						{index > 0 && (
							<ChevronRight
								aria-hidden="true"
								className="size-3.5 shrink-0 text-foreground/30"
							/>
						)}
						{item.href ? (
							<Link
								className="truncate transition-colors hover:text-foreground"
								href={item.href}
							>
								{item.name}
							</Link>
						) : (
							<span aria-current="page" className="truncate text-foreground/70">
								{item.name}
							</span>
						)}
					</li>
				))}
			</ol>
		</nav>
	);
}

/**
 * The directory card of a landing entry, or null when the API did not answer
 * its card fields (an API older than the web host).
 */
function cardEntry(
	kind: LandingKind,
	item: LandingEntry
): DiscoveryEntry | null {
	const card = item.card;
	if (!card) {
		return null;
	}
	return toEntry({
		_id: card._id,
		brand: card.brand,
		categories: item.categories,
		featured: card.featured,
		github: { pushedAt: card.pushedAt, stars: card.stars },
		kind,
		logo: card.logo,
		name: item.name,
		ogImage: card.ogImage,
		pricing: item.pricing as ApiEntry["pricing"],
		repoUrl: card.repoUrl,
		slug: item.slug,
		sponsored: card.sponsored,
		tagline: item.tagline,
	} as ApiEntry);
}

/** An entry without card fields: its name, tagline and pricing in a frame. */
function PlainEntry({ item, kind }: { item: LandingEntry; kind: LandingKind }) {
	return (
		<Link
			className={cn(PANEL_HOVER, "flex flex-col gap-1 p-4")}
			href={landingEntryPath(kind, item.slug)}
		>
			<span className="font-medium text-[15px] text-foreground">
				{item.name}
			</span>
			{item.tagline && (
				<span className="line-clamp-2 text-[13.5px] text-foreground/60">
					{item.tagline}
				</span>
			)}
			<span className="mt-1 text-[12.5px] text-foreground/60">
				{[pricingLabel(item.pricing), item.publisher?.name]
					.filter(Boolean)
					.join(" · ")}
			</span>
		</Link>
	);
}

/** The entries of a landing page as the cards of the directory. */
export function LandingEntryGrid({
	className,
	items,
	kind,
}: {
	/** Replaces the columns of the directory grid, for a narrower place. */
	className?: string;
	items: LandingEntry[];
	kind: LandingKind;
}) {
	return (
		<div className={className ?? LANDING_GRID}>
			{items.map((item) => {
				const entry = cardEntry(kind, item);
				return entry ? (
					<CatalogEntryCard entry={entry} headingLevel="h3" key={item.slug} />
				) : (
					<PlainEntry item={item} key={item.slug} kind={kind} />
				);
			})}
		</div>
	);
}

/** "412 tools", or "The 60 most viewed of 412 tools" for a longer list. */
function countLine(shown: number, total: number, noun: string): string {
	const all = total.toLocaleString("en-US");
	return total > shown
		? `The ${shown.toLocaleString("en-US")} most viewed of ${all} ${noun}`
		: `${all} ${noun}`;
}

export function CategoryLandingView({
	data,
	follow,
}: {
	data: CategoryLandingData;
	/** The Follow button of the category. */
	follow?: ReactNode;
}) {
	const labels = LANDING_LABELS[data.kind];
	const listPath = kindListingPath(data.kind);
	const directoryPath = categoryHref(data.kind, data.category.name);
	const title = categoryLandingTitle(data);
	const noun = data.count === 1 ? labels.singular : labels.plural;
	const hasMore = data.count > data.items.length;
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			{categoryLandingJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<PageHeader
				actions={
					<>
						{follow}
						<Link className={SECONDARY_ACTION} href={directoryPath}>
							Search and sort
							<ArrowRight aria-hidden="true" className="size-4" />
						</Link>
					</>
				}
				breadcrumbs={
					<Breadcrumbs
						items={[
							{ name: labels.list, href: listPath },
							{ name: data.category.name },
						]}
					/>
				}
				className="mb-8 pt-8 sm:pt-10"
				subtitle={buildCategoryIntro(data)}
				title={title}
			/>

			<ChipRow
				active={data.category.slug}
				className={cn(PILL_ROW, "mb-8")}
				label={`${labels.list} by category`}
			>
				<Link className={pillClass(false, SMALL_PILL)} href={listPath}>
					Every category
				</Link>
				<Link
					aria-current="page"
					className={pillClass(true, SMALL_PILL)}
					href={categoryLandingPath(data.kind, data.category.slug)}
				>
					{data.category.name}
					<span className="text-background/60 tabular-nums">
						{data.count.toLocaleString("en-US")}
					</span>
				</Link>
				{data.related.map((related) => (
					<Link
						className={pillClass(false, SMALL_PILL)}
						href={categoryLandingPath(data.kind, related.slug)}
						key={related.slug}
					>
						{related.name}
					</Link>
				))}
			</ChipRow>

			{data.items.length > 0 && (
				<section aria-labelledby="landing-list">
					<h2 className={cn(COUNT_LINE, "mb-5")} id="landing-list">
						{countLine(data.items.length, data.count, noun)}
					</h2>
					<LandingEntryGrid items={data.items} kind={data.kind} />
					{hasMore && (
						<div className="mt-10 flex justify-center">
							<Link className={SECONDARY_ACTION} href={directoryPath}>
								See all {data.count.toLocaleString("en-US")} in the directory
								<ArrowRight aria-hidden="true" className="size-4" />
							</Link>
						</div>
					)}
				</section>
			)}

			{data.publishers.length > 0 && (
				<section className="mt-14">
					<h2 className={SECTION_TITLE}>Publishers in {data.category.name}</h2>
					<div className="mt-3 flex flex-wrap gap-1.5">
						{data.publishers.map((publisher) => (
							<Link
								className={pillClass(false, SMALL_PILL)}
								href={`/publishers/${encodeURIComponent(publisher.slug)}`}
								key={publisher.slug}
							>
								{publisher.name}
								<span className="text-foreground/60 tabular-nums">
									{publisher.count.toLocaleString("en-US")}
								</span>
							</Link>
						))}
					</div>
				</section>
			)}

			<ListShare
				className="mt-8"
				path={categoryLandingPath(data.kind, data.category.slug)}
				title={title}
			/>
		</div>
	);
}

/** One cell of the comparison: the frame of a row comes from its cells. */
const CELL = "px-3 py-2.5 first:rounded-l-xl last:rounded-r-xl";

function ComparisonTable({ data }: { data: AlternativesData }) {
	const rows = [data.entry, ...data.items];
	return (
		<div className="mt-3 rounded-[22px] bg-frame p-1.5">
			{/* The card stays still; the table scrolls (and fades) inside it. */}
			<div className="overflow-x-auto rounded-[16px]">
				<table className="w-full min-w-[520px] border-separate border-spacing-0 text-left text-[13.5px]">
					<thead className="text-foreground/60">
						<tr>
							<th className={cn(CELL, "font-normal")} scope="col">
								Name
							</th>
							<th className={cn(CELL, "font-normal")} scope="col">
								Publisher
							</th>
							<th className={cn(CELL, "font-normal")} scope="col">
								Pricing
							</th>
							<th className={cn(CELL, "font-normal")} scope="col">
								Source code
							</th>
							<th
								className={cn(CELL, "hidden font-normal lg:table-cell")}
								scope="col"
							>
								Categories
							</th>
						</tr>
					</thead>
					<tbody className="text-foreground/65">
						{rows.map((row) => {
							// The entry the page is about stands out in the page colour.
							const cell = cn(
								CELL,
								row.slug === data.entry.slug
									? "bg-background"
									: "group-hover:bg-frame-hover"
							);
							return (
								<tr className="group" key={row.slug}>
									<th className={cn(cell, "font-medium")} scope="row">
										<Link
											className="text-foreground hover:underline"
											href={landingEntryPath(data.kind, row.slug)}
										>
											{row.name}
										</Link>
									</th>
									<td className={cell}>
										{row.publisher ? (
											<Link
												className="transition-colors hover:text-foreground"
												href={`/publishers/${encodeURIComponent(row.publisher.slug)}`}
											>
												{row.publisher.name}
											</Link>
										) : (
											"Not listed"
										)}
									</td>
									<td className={cell}>{pricingLabel(row.pricing)}</td>
									<td className={cell}>{sourceLabel(row)}</td>
									<td className={cn(cell, "hidden lg:table-cell")}>
										{row.categories.length > 0
											? row.categories.join(", ")
											: "Not listed"}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</div>
	);
}

export function AlternativesView({ data }: { data: AlternativesData }) {
	const labels = LANDING_LABELS[data.kind];
	const entryPath = landingEntryPath(data.kind, data.entry.slug);
	const listPath = kindListingPath(data.kind);
	const title = `Alternatives to ${data.entry.name}`;
	const noun = data.count === 1 ? labels.singular : labels.plural;
	const total = data.count.toLocaleString("en-US");
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			{alternativesJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<PageHeader
				actions={
					<Link className={SECONDARY_ACTION} href={entryPath}>
						Open {data.entry.name}
						<ArrowRight aria-hidden="true" className="size-4" />
					</Link>
				}
				breadcrumbs={
					<Breadcrumbs
						items={[
							{ name: labels.list, href: listPath },
							{ name: data.entry.name, href: entryPath },
							{ name: "Alternatives" },
						]}
					/>
				}
				className="mb-8 pt-8 sm:pt-10"
				subtitle={buildAlternativesIntro(data)}
				title={title}
			/>

			<nav
				aria-label={`Categories of ${data.entry.name}`}
				className={cn(PILL_ROW, "mb-8")}
			>
				{data.entry.categories.map((name) => (
					<Link
						className={pillClass(false, SMALL_PILL)}
						href={categoryChipHref(data.kind, name)}
						key={name}
					>
						{name}
					</Link>
				))}
				<Link className={pillClass(false, SMALL_PILL)} href={listPath}>
					All {labels.plural}
				</Link>
			</nav>

			{data.items.length > 0 && (
				<>
					<section aria-labelledby="alternatives-list">
						<h2 className={cn(COUNT_LINE, "mb-5")} id="alternatives-list">
							{data.count > data.items.length
								? `${data.items.length.toLocaleString("en-US")} of ${total} ${noun}`
								: `${total} ${noun}`}
						</h2>
						<LandingEntryGrid items={data.items} kind={data.kind} />
					</section>

					<section className="mt-14">
						<h2 className={SECTION_TITLE}>Side by side</h2>
						<ComparisonTable data={data} />
					</section>
				</>
			)}

			<ListShare
				className="mt-8"
				path={alternativesPath(data.kind, data.entry.slug)}
				title={title}
			/>
		</div>
	);
}
