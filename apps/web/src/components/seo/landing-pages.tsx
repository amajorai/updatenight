import {
	alternativesPath,
	categoryLandingPath,
} from "@updatenight/types/landings";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChipRow } from "@/src/components/directory/chip-row";
import {
	pillClass,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { categoryHref, kindListingPath } from "@/src/lib/kind-path";
import {
	type AlternativesData,
	alternativesJsonLd,
	alternativesRule,
	alternativesTitle,
	answersJsonLd,
	buildAlternativesIntro,
	buildCategoryIntro,
	type CategoryLandingData,
	categoryAnswers,
	categoryChipHref,
	categoryLandingJsonLd,
	categoryLandingTitle,
	categoryNoun,
	isRankedByStars,
	LANDING_LABELS,
	landingEntryPath,
	numberText,
	rankingRule,
} from "@/src/lib/seo/landings";
import { ComparisonLinks } from "./comparison-links";
import { FactsTable } from "./facts-table";
import { LandingEntryGrid } from "./landing-cards";
import {
	Answers,
	Breadcrumbs,
	COUNT_LINE,
	PILL_ROW,
	SMALL_PILL,
} from "./landing-parts";

export { LANDING_GRID, LandingEntryGrid } from "./landing-cards";

/**
 * Server-rendered bodies of the programmatic landing pages, in the look of
 * the directory: the same heading, pills and cards. Every link is a plain
 * anchor in the HTML, so crawlers follow them without running scripts.
 */

/** How many of a category the table compares; the cards show the rest too. */
const TABLE_ROWS = 10;

/** A line that says how a list is chosen or ordered. */
const RULE_LINE =
	"max-w-2xl text-pretty text-[13.5px] text-foreground/60 leading-relaxed";

/** "412 tools", or "60 of 412 tools" for a longer list. */
function countLine(shown: number, total: number, noun: string): string {
	return total > shown
		? `${numberText(shown)} of ${numberText(total)} ${noun}`
		: `${numberText(total)} ${noun}`;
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
	const answers = categoryAnswers(data);
	// Only entries whose stars are known can stand in a table by stars.
	const top = isRankedByStars(data)
		? data.items
				.slice(0, TABLE_ROWS)
				.filter((item) => item.card?.stars !== undefined)
		: [];
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			{categoryLandingJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			{answers.length > 0 && <JsonLd data={answersJsonLd(answers)} />}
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
						{numberText(data.count)}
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

			{top.length > 1 && (
				<section className="mb-14">
					<h2 className={SECTION_TITLE}>The first {top.length} side by side</h2>
					<FactsTable
						kind={data.kind}
						label={`${title}, the first ${top.length} side by side`}
						ranked
						rows={top}
					/>
				</section>
			)}

			{data.items.length > 0 && (
				<section aria-labelledby="landing-list">
					<h2 className={COUNT_LINE} id="landing-list">
						{countLine(data.items.length, data.count, noun)}
					</h2>
					<p className={cn(RULE_LINE, "mt-1 mb-5")}>{rankingRule(data)}</p>
					<LandingEntryGrid items={data.items} kind={data.kind} />
					{hasMore && (
						<div className="mt-10 flex justify-center">
							<Link className={SECONDARY_ACTION} href={directoryPath}>
								See all {numberText(data.count)} in the directory
								<ArrowRight aria-hidden="true" className="size-4" />
							</Link>
						</div>
					)}
				</section>
			)}

			<Answers
				answers={answers}
				title={`About these ${categoryNoun(data.kind, data.category)}`}
			/>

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
									{numberText(publisher.count)}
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

export function AlternativesView({ data }: { data: AlternativesData }) {
	const labels = LANDING_LABELS[data.kind];
	const entryPath = landingEntryPath(data.kind, data.entry.slug);
	const listPath = kindListingPath(data.kind);
	const title = alternativesTitle(data);
	const noun = data.count === 1 ? labels.singular : labels.plural;
	// Too few close matches: the page shows what is near and says so.
	const similar = data.indexable ? [] : data.similar;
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
					<section>
						<h2 className={SECTION_TITLE}>Side by side</h2>
						<FactsTable
							highlight={data.entry.slug}
							kind={data.kind}
							label={`${data.entry.name} and its alternatives`}
							rows={[data.entry, ...data.items]}
						/>
						<p className={cn(RULE_LINE, "mt-3 px-3")}>
							{alternativesRule(data)}
						</p>
					</section>

					{data.kind === "tool" && (
						<ComparisonLinks
							className="mt-10"
							slugs={[data.entry.slug]}
							title={`${data.entry.name} against one other tool`}
						/>
					)}

					<section aria-labelledby="alternatives-list" className="mt-14">
						<h2 className={cn(COUNT_LINE, "mb-5")} id="alternatives-list">
							{countLine(data.items.length, data.count, noun)}
						</h2>
						<LandingEntryGrid items={data.items} kind={data.kind} />
					</section>
				</>
			)}

			{similar.length > 0 && (
				<section className={cn(data.items.length > 0 && "mt-14")}>
					<h2 className={cn(SECTION_TITLE, "mb-5")}>
						Other {labels.plural} in the same categories
					</h2>
					<LandingEntryGrid items={similar} kind={data.kind} />
				</section>
			)}

			<ListShare
				className="mt-8"
				path={alternativesPath(data.kind, data.entry.slug)}
				title={title}
			/>
		</div>
	);
}
