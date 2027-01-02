import { comparisonPath } from "@updatenight/types/landing-compare";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import {
	pillClass,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	type ComparisonLink,
	comparisonName,
	comparisonsOf,
} from "@/src/lib/seo/landings-compare";
import { fetchLandingOverview } from "@/src/lib/seo/landings-data";

/** A wrapping row of comparisons, each a link to its page. */
export function ComparisonPills({
	items,
}: {
	items: readonly ComparisonLink[];
}) {
	return (
		<ul className="mt-3 flex flex-wrap gap-1.5">
			{items.map((item) => (
				<li className="min-w-0" key={item.pair}>
					<Link
						className={cn(
							pillClass(false, "h-8 px-3.5 text-[13px]"),
							"max-w-full"
						)}
						href={comparisonPath(item.pair)}
					>
						<span className="truncate">{comparisonName(item)}</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

/** The comparisons these tools are in; nothing when there are none. */
export async function ComparisonLinks({
	className,
	exceptPair,
	slugs,
	title = "Side by side",
}: {
	className?: string;
	/** The comparison the page itself shows. */
	exceptPair?: string;
	slugs: readonly string[];
	title?: string;
}) {
	const items = comparisonsOf(await fetchLandingOverview(), slugs, exceptPair);
	return items.length > 0 ? (
		<section className={className}>
			<h2 className={SECTION_TITLE}>{title}</h2>
			<ComparisonPills items={items} />
		</section>
	) : null;
}
