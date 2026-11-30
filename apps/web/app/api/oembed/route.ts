import { fetchShareCard } from "@/src/lib/share/card";
import { oembedResponse, parseListingUrl } from "@/src/lib/share/embed";

/**
 * oEmbed (https://oembed.com): GET /api/oembed?url=<listing page>&format=json
 * answers with the embed card iframe (type rich). Only listing pages of this
 * site are answered; any other url is 404 and no request is made for it, so
 * the endpoint cannot be used to fetch other addresses. JSON only.
 */

const HEADERS = {
	"Access-Control-Allow-Origin": "*",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
} as const;

const fail = (status: 400 | 404 | 501, error: string) =>
	Response.json(
		{ error },
		{
			status,
			headers: { ...HEADERS, "Cache-Control": "public, max-age=300" },
		}
	);

export async function GET(request: Request) {
	const params = new URL(request.url).searchParams;
	const format = params.get("format");
	if (format && format !== "json") {
		return fail(501, "Only format=json is supported");
	}
	const url = params.get("url");
	if (!url) {
		return fail(400, "The url parameter is required");
	}
	const listing = parseListingUrl(url);
	if (!listing) {
		return fail(404, "Not an Update Night listing");
	}
	const card = await fetchShareCard(listing.kind, listing.slug);
	if (!card) {
		return fail(404, "Not found");
	}
	const maxwidth = Number.parseInt(params.get("maxwidth") ?? "", 10);
	return Response.json(
		oembedResponse(listing, card, {
			maxwidth: Number.isNaN(maxwidth) ? undefined : maxwidth,
		}),
		{
			headers: {
				...HEADERS,
				"Cache-Control": "public, max-age=3600, s-maxage=86400",
			},
		}
	);
}
