import { fetchShareCard } from "@/src/lib/share/card";
import type { ListingKind } from "@/src/lib/share/embed";
import { ListingPromote } from "./listing-promote";
import { OEmbedLink } from "./oembed-link";

/**
 * What every listing page gets below its content: oEmbed discovery and the
 * folded badge and embed panels. The card (logo, saves) comes from the
 * cached public card; when the API cannot give it the panels still show,
 * without a count.
 */
export async function ListingShareExtras({
	className,
	kind,
	name,
	slug,
	tagline,
}: {
	className?: string;
	kind: ListingKind;
	name: string;
	slug: string;
	tagline?: string;
}) {
	const card = await fetchShareCard(kind, slug).catch(() => null);
	return (
		<>
			<OEmbedLink kind={kind} slug={slug} title={name} />
			<ListingPromote
				className={className}
				kind={kind}
				logo={card?.logo}
				name={name}
				saves={card?.saves}
				slug={slug}
				tagline={tagline}
			/>
		</>
	);
}
