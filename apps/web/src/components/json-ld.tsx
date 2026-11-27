import { serializeJsonLd } from "@/src/lib/json-ld";

/** Structured data for search engines, rendered in the page body. */
export function JsonLd({ data }: { data: unknown }) {
	return (
		<script
			// The payload is escaped by serializeJsonLd, so entry text cannot
			// close the script element.
			// biome-ignore lint/security/noDangerouslySetInnerHtml: escaped JSON-LD payload
			dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
			type="application/ld+json"
		/>
	);
}
