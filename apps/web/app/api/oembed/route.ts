import { fetchShareCard } from "@/src/lib/share/card";
import { oembedResponse, parseListingUrl } from "@/src/lib/share/embed";
import {
	type OEmbedFormat,
	oembedErrorXml,
	oembedXml,
	parseOEmbedFormat,
} from "@/src/lib/share/oembed-xml";

/**
 * oEmbed (https://oembed.com): GET /api/oembed?url=<listing page>&format=json
 * or format=xml answers with the embed card iframe (type rich). Only listing
 * pages of this site are answered; any other url is 404 and no request is
 * made for it, so the endpoint cannot be used to fetch other addresses. Any
 * other format is 501, as the spec asks.
 */

const HEADERS = {
	"Access-Control-Allow-Origin": "*",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
} as const;

const XML_TYPE = "text/xml; charset=utf-8";

const fail = (
	status: 400 | 404 | 501,
	error: string,
	format: OEmbedFormat = "json"
) => {
	const headers = { ...HEADERS, "Cache-Control": "public, max-age=300" };
	return format === "xml"
		? new Response(oembedErrorXml(error), {
				status,
				headers: { ...headers, "Content-Type": XML_TYPE },
			})
		: Response.json({ error }, { status, headers });
};

export async function GET(request: Request) {
	const params = new URL(request.url).searchParams;
	const format = parseOEmbedFormat(params.get("format"));
	if (!format) {
		return fail(501, "Only format=json and format=xml are supported");
	}
	const url = params.get("url");
	if (!url) {
		return fail(400, "The url parameter is required", format);
	}
	const listing = parseListingUrl(url);
	if (!listing) {
		return fail(404, "Not an Update Night listing", format);
	}
	const card = await fetchShareCard(listing.kind, listing.slug);
	if (!card) {
		return fail(404, "Not found", format);
	}
	const maxwidth = Number.parseInt(params.get("maxwidth") ?? "", 10);
	const answer = oembedResponse(listing, card, {
		maxwidth: Number.isNaN(maxwidth) ? undefined : maxwidth,
	});
	const headers = {
		...HEADERS,
		"Cache-Control": "public, max-age=3600, s-maxage=86400",
	};
	return format === "xml"
		? new Response(oembedXml(answer), {
				headers: { ...headers, "Content-Type": XML_TYPE },
			})
		: Response.json(answer, { headers });
}
