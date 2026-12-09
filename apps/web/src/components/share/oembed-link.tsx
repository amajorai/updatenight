import { type ListingKind, listingPath } from "@/src/lib/share/embed";
import { absoluteUrl } from "@/src/lib/share/links";

/** The oEmbed endpoint address for a listing page, in JSON or XML. */
export function oembedDiscoveryUrl(
	kind: ListingKind,
	slug: string,
	format: "json" | "xml" = "json"
): string {
	const page = absoluteUrl(listingPath(kind, slug));
	return absoluteUrl(
		`/api/oembed?url=${encodeURIComponent(page)}&format=${format}`
	);
}

/**
 * oEmbed discovery for a listing page. React places the link in the head
 * wherever it is rendered, so pages add it without touching their metadata.
 */
export function OEmbedLink({
	kind,
	slug,
	title,
}: {
	kind: ListingKind;
	slug: string;
	title: string;
}) {
	return (
		<>
			<link
				href={oembedDiscoveryUrl(kind, slug)}
				rel="alternate"
				title={title}
				type="application/json+oembed"
			/>
			<link
				href={oembedDiscoveryUrl(kind, slug, "xml")}
				rel="alternate"
				title={title}
				type="text/xml+oembed"
			/>
		</>
	);
}
