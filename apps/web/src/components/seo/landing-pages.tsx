import {
	categoryLandingPath,
	type LandingKind,
} from "@updatenight/types/landings";
import Link from "next/link";
import { JsonLd } from "@/src/components/json-ld";
import { PAGE_FRAME } from "@/src/components/page-shell";
import { kindListingPath } from "@/src/lib/kind-path";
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
 * Server-rendered bodies of the programmatic landing pages. Every link is a
 * plain anchor in the HTML, so crawlers follow them without running scripts.
 */

const CHIP =
	"inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs transition-colors hover:bg-foreground/20 hover:text-foreground";

function Breadcrumbs({ items }: { items: { href?: string; name: string }[] }) {
	return (
		<nav aria-label="Breadcrumb" className="mb-4 text-foreground/50 text-sm">
			<ol className="flex flex-wrap items-center gap-1.5">
				{items.map((item, index) => (
					<li className="flex items-center gap-1.5" key={item.name}>
						{index > 0 && <span aria-hidden="true">/</span>}
						{item.href ? (
							<Link className="hover:text-foreground" href={item.href}>
								{item.name}
							</Link>
						) : (
							<span aria-current="page">{item.name}</span>
						)}
					</li>
				))}
			</ol>
		</nav>
	);
}

/** A ranked list of entry cards with what the listing states about each. */
export function LandingEntryList({
	items,
	kind,
}: {
	items: LandingEntry[];
	kind: LandingKind;
}) {
	return (
		<ol className="divide-y divide-foreground/10">
			{items.map((item) => (
				<li className="py-3" key={item.slug}>
					<Link
						className="font-medium text-base text-foreground hover:underline"
						href={landingEntryPath(kind, item.slug)}
					>
						{item.name}
					</Link>
					{item.tagline && (
						<p className="text-foreground/70 text-sm">{item.tagline}</p>
					)}
					<p className="mt-1 text-foreground/50 text-xs">
						{pricingLabel(item.pricing)}
						{item.publisher && (
							<>
								{" · "}
								<Link
									className="hover:text-foreground"
									href={`/publishers/${encodeURIComponent(item.publisher.slug)}`}
								>
									{item.publisher.name}
								</Link>
							</>
						)}
					</p>
				</li>
			))}
		</ol>
	);
}

export function CategoryLandingView({ data }: { data: CategoryLandingData }) {
	const labels = LANDING_LABELS[data.kind];
	const listPath = kindListingPath(data.kind);
	return (
		<div className={`${PAGE_FRAME} py-8`}>
			{categoryLandingJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<Breadcrumbs
				items={[
					{ name: labels.list, href: listPath },
					{ name: data.category.name },
				]}
			/>
			<h1 className="mb-2 font-medium text-foreground text-lg tracking-tight">
				{categoryLandingTitle(data)}
			</h1>
			<p className="mb-6 text-base text-foreground/70 leading-relaxed">
				{buildCategoryIntro(data)}
			</p>

			{data.items.length > 0 ? (
				<section className="mb-8">
					<h2 className="mb-2 font-medium text-base text-foreground">
						{labels.list} in {data.category.name}
					</h2>
					{data.count > data.items.length && (
						<p className="text-foreground/50 text-sm">
							Showing {data.items.length} of {data.count}.
						</p>
					)}
					<LandingEntryList items={data.items} kind={data.kind} />
				</section>
			) : null}

			{data.publishers.length > 0 && (
				<section className="mb-8">
					<h2 className="mb-2 font-medium text-base text-foreground">
						Publishers in {data.category.name}
					</h2>
					<div className="flex flex-wrap gap-1.5">
						{data.publishers.map((publisher) => (
							<Link
								className={CHIP}
								href={`/publishers/${encodeURIComponent(publisher.slug)}`}
								key={publisher.slug}
							>
								{publisher.name}
							</Link>
						))}
					</div>
				</section>
			)}

			<section className="mb-8">
				<h2 className="mb-2 font-medium text-base text-foreground">
					Related categories
				</h2>
				<div className="flex flex-wrap gap-1.5">
					{data.related.map((related) => (
						<Link
							className={CHIP}
							href={categoryLandingPath(data.kind, related.slug)}
							key={related.slug}
						>
							{related.name}
						</Link>
					))}
					<Link className={CHIP} href={listPath}>
						All {labels.plural}
					</Link>
				</div>
			</section>
		</div>
	);
}

export function AlternativesView({ data }: { data: AlternativesData }) {
	const labels = LANDING_LABELS[data.kind];
	const entryPath = landingEntryPath(data.kind, data.entry.slug);
	const rows = [data.entry, ...data.items];
	return (
		<div className={`${PAGE_FRAME} py-8`}>
			{alternativesJsonLd(data).map((item) => (
				<JsonLd data={item} key={item["@type"]} />
			))}
			<Breadcrumbs
				items={[
					{ name: labels.list, href: kindListingPath(data.kind) },
					{ name: data.entry.name, href: entryPath },
					{ name: "Alternatives" },
				]}
			/>
			<h1 className="mb-2 font-medium text-foreground text-lg tracking-tight">
				Alternatives to {data.entry.name}
			</h1>
			<p className="mb-6 text-base text-foreground/70 leading-relaxed">
				{buildAlternativesIntro(data)}
			</p>

			{data.items.length > 0 && (
				<section className="mb-8">
					<h2 className="mb-2 font-medium text-base text-foreground">
						Comparison
					</h2>
					<div className="overflow-x-auto">
						<table className="w-full text-left text-sm">
							<thead className="text-foreground/50">
								<tr>
									<th className="py-2 pr-4 font-medium" scope="col">
										Name
									</th>
									<th className="py-2 pr-4 font-medium" scope="col">
										Publisher
									</th>
									<th className="py-2 pr-4 font-medium" scope="col">
										Pricing
									</th>
									<th className="py-2 pr-4 font-medium" scope="col">
										Source code
									</th>
									<th className="py-2 font-medium" scope="col">
										Categories
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-foreground/10 text-foreground/70">
								{rows.map((row) => (
									<tr key={row.slug}>
										<th className="py-2 pr-4 font-medium" scope="row">
											<Link
												className="text-foreground hover:underline"
												href={landingEntryPath(data.kind, row.slug)}
											>
												{row.name}
											</Link>
										</th>
										<td className="py-2 pr-4">
											{row.publisher ? (
												<Link
													className="hover:text-foreground"
													href={`/publishers/${encodeURIComponent(row.publisher.slug)}`}
												>
													{row.publisher.name}
												</Link>
											) : (
												"Not listed"
											)}
										</td>
										<td className="py-2 pr-4">{pricingLabel(row.pricing)}</td>
										<td className="py-2 pr-4">{sourceLabel(row)}</td>
										<td className="py-2">
											{row.categories.length > 0
												? row.categories.join(", ")
												: "Not listed"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			)}

			{data.items.length > 0 && (
				<section className="mb-8">
					<h2 className="mb-2 font-medium text-base text-foreground">
						The alternatives
					</h2>
					<LandingEntryList items={data.items} kind={data.kind} />
				</section>
			)}

			<section className="mb-8">
				<h2 className="mb-2 font-medium text-base text-foreground">
					Browse by category
				</h2>
				<div className="flex flex-wrap gap-1.5">
					<Link className={CHIP} href={entryPath}>
						{data.entry.name}
					</Link>
					{data.entry.categories.map((name) => (
						<CategoryChip key={name} kind={data.kind} name={name} />
					))}
					<Link className={CHIP} href={kindListingPath(data.kind)}>
						All {labels.plural}
					</Link>
				</div>
			</section>
		</div>
	);
}

function CategoryChip({ kind, name }: { kind: LandingKind; name: string }) {
	return (
		<Link className={CHIP} href={categoryChipHref(kind, name)}>
			{name}
		</Link>
	);
}
