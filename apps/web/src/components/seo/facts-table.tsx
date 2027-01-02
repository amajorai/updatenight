import type { LandingKind } from "@updatenight/types/landings";
import {
	formatStars,
	StarIcon,
} from "@updatenight/ui/components/entry-card-media";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import {
	type LandingEntry,
	landingEntryPath,
	pricingLabel,
	sourceLabel,
} from "@/src/lib/seo/landings";

/** One cell of the table: the frame of a row comes from its cells. */
export const FACTS_CELL = "px-3 py-2.5 first:rounded-l-xl last:rounded-r-xl";

/** The card stays still; the table scrolls (and fades) inside it. */
export const FACTS_FRAME = "mt-3 rounded-[22px] bg-frame p-1.5";

function tagWords(tags: readonly string[] | undefined): string {
	return (tags ?? []).map((tag) => tag.replaceAll("-", " ")).join(", ");
}

/**
 * The facts people choose by, one entry a row: GitHub stars, the last change
 * in the repository, the price and the source code. What a listing does not
 * say is named as such.
 */
export function FactsTable({
	highlight,
	kind,
	label,
	ranked = false,
	rows,
}: {
	/** Slug of the entry the page is about; it stands out. */
	highlight?: string;
	kind: LandingKind;
	/** What the table holds, for screen readers. */
	label: string;
	/** Number the rows. */
	ranked?: boolean;
	rows: readonly LandingEntry[];
}) {
	const withShared = rows.some((row) => row.shared?.length);
	const head = cn(FACTS_CELL, "whitespace-nowrap font-normal");
	return (
		<div className={FACTS_FRAME}>
			<div className="overflow-x-auto rounded-[16px]">
				<table className="w-full min-w-[560px] border-separate border-spacing-0 text-left text-[13.5px]">
					<caption className="sr-only">{label}</caption>
					<thead className="text-foreground/60">
						<tr>
							<th className={head} scope="col">
								Name
							</th>
							<th className={head} scope="col">
								GitHub stars
							</th>
							<th className={head} scope="col">
								Last update
							</th>
							<th className={head} scope="col">
								Price
							</th>
							<th className={head} scope="col">
								Source code
							</th>
							{withShared && (
								<th className={cn(head, "hidden lg:table-cell")} scope="col">
									In common
								</th>
							)}
						</tr>
					</thead>
					<tbody className="text-foreground/65">
						{rows.map((row, index) => {
							const stars = row.card?.stars;
							const cell = cn(
								FACTS_CELL,
								row.slug === highlight
									? "bg-background"
									: "group-hover:bg-frame-hover"
							);
							return (
								<tr className="group" key={row.slug}>
									<th className={cn(cell, "font-medium")} scope="row">
										<span className="flex">
											{ranked && (
												<span className="mr-2 min-w-4 shrink-0 font-normal text-foreground/60 tabular-nums">
													{index + 1}
												</span>
											)}
											<Link
												className="text-foreground hover:underline"
												href={landingEntryPath(kind, row.slug)}
											>
												{row.name}
											</Link>
										</span>
									</th>
									<td className={cn(cell, "tabular-nums")}>
										{stars === undefined ? (
											"Not listed"
										) : (
											<span className="inline-flex items-center gap-1.5">
												<StarIcon className="size-3.5" />
												{formatStars(stars)}
											</span>
										)}
									</td>
									<td className={cn(cell, "whitespace-nowrap")}>
										<LocalTime
											fallback="Not known"
											format="shortMonthYear"
											value={row.card?.pushedAt}
										/>
									</td>
									<td className={cell}>{pricingLabel(row.pricing)}</td>
									<td className={cell}>{sourceLabel(row)}</td>
									{withShared && (
										<td className={cn(cell, "hidden lg:table-cell")}>
											{tagWords(row.shared)}
										</td>
									)}
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</div>
	);
}
