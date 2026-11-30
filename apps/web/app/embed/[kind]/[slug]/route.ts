import { fetchShareCard } from "@/src/lib/share/card";
import {
	embedLinkUrl,
	LISTING_LABELS,
	parseListing,
} from "@/src/lib/share/embed";
import {
	EMBED_CONTENT_SECURITY_POLICY,
	renderEmbedHtml,
} from "@/src/lib/share/embed-html";

/**
 * The embed card: GET /embed/<kind>/<slug>, optional `theme=dark`. A small
 * HTML page for an iframe on other sites (400 x 168). It is the only route
 * that any site may frame: its own policy says `frame-ancestors *`, and the
 * proxy leaves /embed/ out of the site-wide frame protection
 * (src/lib/share/frame-policy.ts). No script, no cookies read, no app shell.
 */

const HEADERS = {
	"Content-Security-Policy": EMBED_CONTENT_SECURITY_POLICY,
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
} as const;

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ kind: string; slug: string }> }
) {
	const { kind, slug } = await params;
	const listing = parseListing(kind, slug);
	const card = listing
		? await fetchShareCard(listing.kind, listing.slug)
		: null;
	if (!(listing && card)) {
		return new Response("Not found", {
			status: 404,
			headers: {
				...HEADERS,
				"Content-Type": "text/plain; charset=utf-8",
				"Cache-Control": "public, max-age=300",
			},
		});
	}
	const theme =
		new URL(request.url).searchParams.get("theme") === "dark"
			? "dark"
			: "light";
	const html = renderEmbedHtml(
		{
			name: card.name,
			tagline: card.tagline,
			logo: card.logo,
			kindLabel: LISTING_LABELS[listing.kind],
			href: embedLinkUrl(listing.kind, listing.slug),
		},
		theme
	);
	return new Response(html, {
		headers: {
			...HEADERS,
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "public, max-age=300, s-maxage=3600",
		},
	});
}
