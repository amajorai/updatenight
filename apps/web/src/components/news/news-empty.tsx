import type { ItemOrigin } from "@updatenight/types/origin";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import Link from "next/link";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { newsHref } from "./news-filters";

/**
 * What the news page shows without stories: a page past the last one and a
 * filter that finds nothing each say so and link on. Only a site without any
 * news says there is none yet.
 */
export function NewsEmpty({
	category,
	origin,
	total,
}: {
	category?: string;
	origin?: ItemOrigin;
	/** How many stories the list has on all its pages. */
	total: number;
}) {
	const icon = <Newspaper aria-hidden="true" className="size-5" />;
	if (total > 0) {
		return (
			<EmptyState
				action={
					<Link
						className={SECONDARY_ACTION}
						href={newsHref(category, 1, origin)}
					>
						Newest news
					</Link>
				}
				description="This page is past the last one."
				icon={icon}
				title="No news on this page"
			/>
		);
	}
	if (category || origin) {
		return (
			<EmptyState
				action={
					<Link className={SECONDARY_ACTION} href={newsHref()}>
						All news
					</Link>
				}
				description="Nothing matches this filter right now."
				icon={icon}
				title="No news with this filter"
			/>
		);
	}
	return (
		<EmptyState
			description="News shared by the community shows up here, newest first."
			icon={icon}
			title="No news yet"
		/>
	);
}
