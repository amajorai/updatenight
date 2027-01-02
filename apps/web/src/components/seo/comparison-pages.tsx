import {
	COMPARISONS_PATH,
	comparisonPath,
} from "@updatenight/types/landing-compare";
import { alternativesPath } from "@updatenight/types/landings";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import {
	PANEL,
	QUIET_LINK,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { kindListingPath } from "@/src/lib/kind-path";
import { joinNames, landingEntryPath } from "@/src/lib/seo/landings";
import {
	buildComparisonIntro,
	buildComparisonsIntro,
	COMPARISONS_TITLE,
	type ComparisonData,
	type ComparisonSide,
	comparisonJsonLd,
	comparisonName,
	comparisonRows,
	comparisonsJsonLd,
	type LandingOverview,
} from "@/src/lib/seo/landings-compare";
import { ComparisonLinks, ComparisonPills } from "./comparison-links";
import { FACTS_CELL, FACTS_FRAME } from "./facts-table";
import { Breadcrumbs } from "./landing-parts";

/** Server-rendered bodies of a comparison and of the list of them. */

const TOOLS_CRUMB = { name: "Tools", href: kindListingPath("tool") };

const TEXT = "text-[14px] text-foreground/65 leading-relaxed";
const SMALL_TITLE = "font-medium text-[13.5px] text-foreground";

/** What one listing says in its own words. */
function Side({ entry }: { entry: ComparisonSide }) {
	const href = landingEntryPath("tool", entry.slug);
	return (
		<section className={cn(PANEL, "flex min-w-0 flex-col gap-4")}>
			<h2 className="font-medium text-[17px] text-foreground tracking-[-0.01em]">
				<Link className="hover:underline" href={href}>
					{entry.name}
				</Link>
			</h2>
			{entry.description && <p className={TEXT}>{entry.description}</p>}
			{entry.keyFeatures.length > 0 && (
				<div>
					<h3 className={SMALL_TITLE}>Key features</h3>
					<ul className={cn(TEXT, "mt-1 list-disc space-y-1 pl-4")}>
						{entry.keyFeatures.map((feature) => (
							<li key={feature}>{feature}</li>
						))}
					</ul>
				</div>
			)}
			{entry.useCases && (
				<div>
					<h3 className={SMALL_TITLE}>Use cases</h3>
					<p className={cn(TEXT, "mt-1")}>{entry.useCases}</p>
				</div>
			)}
			{entry.limitations && (
				<div>
					<h3 className={SMALL_TITLE}>Limitations</h3>
					<p className={cn(TEXT, "mt-1")}>{entry.limitations}</p>
				</div>
			)}
			<div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-1">
				<Link className={QUIET_LINK} href={href}>
					Open {entry.name}
					<ArrowRight aria-hidden="true" className="size-3.5" />
				</Link>
				<Link
					className={QUIET_LINK}
					href={alternativesPath("tool", entry.slug)}
				>
					{entry.name} alternatives
					<ArrowRight aria-hidden="true" className="size-3.5" />
				</Link>
			</div>
		</section>
	);
}

export function ComparisonView({ data }: { data: ComparisonData }) {
	const { a, b } = data;
	const title = comparisonName(data);
	const shared = data.shared.map((tag) => tag.replaceAll("-", " "));
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			{comparisonJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<PageHeader
				breadcrumbs={
					<Breadcrumbs
						items={[
							TOOLS_CRUMB,
							{ name: "Comparisons", href: COMPARISONS_PATH, plain: true },
							{ name: title },
						]}
					/>
				}
				className="mb-8 pt-8 sm:pt-10"
				subtitle={buildComparisonIntro(data)}
				title={title}
			/>

			<section>
				<h2 className={SECTION_TITLE}>Side by side</h2>
				<div className={FACTS_FRAME}>
					<table className="w-full table-fixed border-separate border-spacing-0 text-left text-[13.5px]">
						<caption className="sr-only">{title}</caption>
						<thead>
							<tr>
								<td className={cn(FACTS_CELL, "w-[27%] sm:w-[20%]")} />
								{[a, b].map((entry) => (
									<th
										className={cn(FACTS_CELL, "break-words font-medium")}
										key={entry.slug}
										scope="col"
									>
										<Link
											className="text-foreground hover:underline"
											href={landingEntryPath("tool", entry.slug)}
										>
											{entry.name}
										</Link>
									</th>
								))}
							</tr>
						</thead>
						<tbody className="text-foreground/65">
							{comparisonRows(data).map((row) => (
								<tr className="group align-top" key={row.label}>
									<th
										className={cn(
											FACTS_CELL,
											"break-words font-normal text-foreground/60 group-hover:bg-frame-hover"
										)}
										scope="row"
									>
										{row.label}
									</th>
									<td
										className={cn(
											FACTS_CELL,
											"break-words text-foreground/80 group-hover:bg-frame-hover"
										)}
									>
										{row.a}
									</td>
									<td
										className={cn(
											FACTS_CELL,
											"break-words text-foreground/80 group-hover:bg-frame-hover"
										)}
									>
										{row.b}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				{shared.length > 0 && (
					<p className="mt-3 px-3 text-[13.5px] text-foreground/60">
						Both listings are tagged {joinNames(shared)}.
					</p>
				)}
			</section>

			<div className="mt-14 grid gap-5 md:grid-cols-2">
				<Side entry={a} />
				<Side entry={b} />
			</div>

			<ComparisonLinks
				className="mt-14"
				exceptPair={data.pair}
				slugs={[a.slug, b.slug]}
				title="More comparisons"
			/>

			<ListShare
				className="mt-8"
				path={comparisonPath(data.pair)}
				title={title}
			/>
		</div>
	);
}

/** The list of every indexed comparison. */
export function ComparisonsView({
	overview,
}: {
	overview: LandingOverview | null;
}) {
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			{comparisonsJsonLd(overview).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<PageHeader
				actions={
					<Link className={SECONDARY_ACTION} href={TOOLS_CRUMB.href}>
						All tools
						<ArrowRight aria-hidden="true" className="size-4" />
					</Link>
				}
				breadcrumbs={
					<Breadcrumbs items={[TOOLS_CRUMB, { name: "Comparisons" }]} />
				}
				className="mb-8 pt-8 sm:pt-10"
				subtitle={buildComparisonsIntro(overview)}
				title={COMPARISONS_TITLE}
			/>
			{overview && <ComparisonPills items={overview.comparisons} />}
		</div>
	);
}
