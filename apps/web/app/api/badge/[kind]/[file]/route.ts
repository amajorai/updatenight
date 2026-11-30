import { renderBadgeSvg } from "@/src/components/share/badge-svg";
import { fetchShareCard } from "@/src/lib/share/card";
import {
	parseBadgeOptions,
	parseListing,
	slugFromSvgFile,
} from "@/src/lib/share/embed";

/**
 * The "Featured on Update Night" badge: GET /api/badge/<kind>/<slug>.svg
 * with optional `theme=dark`, `size=small` and `count=1`. Shown as an image
 * on other sites. Nothing from the request reaches the SVG: kind and slug
 * only pick the listing, the options are matched against fixed values, and
 * the count is the listing's real number of saves, formatted by the badge.
 */

const SVG_HEADERS = {
	"Content-Type": "image/svg+xml; charset=utf-8",
	// An SVG opened on its own runs no script and loads nothing.
	"Content-Security-Policy":
		"default-src 'none'; style-src 'unsafe-inline'; sandbox",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
} as const;

const notFound = () =>
	new Response("Not found", {
		status: 404,
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "public, max-age=300",
		},
	});

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ kind: string; file: string }> }
) {
	const { kind, file } = await params;
	const slug = slugFromSvgFile(file);
	const listing = slug ? parseListing(kind, slug) : null;
	if (!listing) {
		return notFound();
	}
	const options = parseBadgeOptions(new URL(request.url).searchParams);

	let saves: number | undefined;
	let cacheControl =
		"public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";
	try {
		const card = await fetchShareCard(listing.kind, listing.slug);
		if (!card) {
			return notFound();
		}
		saves = card.saves;
	} catch {
		// The API is down: the badge still shows, without a count, and is
		// fetched again soon.
		cacheControl = "public, max-age=300";
	}

	const count =
		options.count && typeof saves === "number" && saves > 0 ? saves : undefined;
	const svg = renderBadgeSvg({
		theme: options.theme,
		size: options.size,
		count,
		label: count === undefined ? undefined : "saves",
	});
	return new Response(svg, {
		headers: { ...SVG_HEADERS, "Cache-Control": cacheControl },
	});
}
