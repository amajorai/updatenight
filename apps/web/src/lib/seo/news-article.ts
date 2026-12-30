import { absoluteUrl, breadcrumbJsonLd } from "../json-ld";
import { SITE_URL } from "../site";
import { clampDescription, SITE_NAME } from "./metadata";
import { SITE_LOGO } from "./structured-data";

/** Google shows at most about this many characters of a headline. */
export const NEWS_HEADLINE_MAX = 110;

const HTTP_URL = /^https?:\/\//i;

export interface NewsArticleInput {
	/** Set when Update Night wrote the article: every story it is written from. */
	compiledFrom?: readonly string[];
	/** Every picture of the story, first one first (absolute URLs). */
	images: readonly string[];
	/** Name of the outlet that published the story. */
	outletName: string;
	/** Site path of the story's page here, the canonical one. */
	path: string;
	postedAt: string;
	/** The story at its source. */
	sourceUrl: string;
	summary?: string;
	title: string;
	updatedAt?: string;
}

/**
 * The pictures of a story's media for structured data: each picture, and the
 * poster frame of each video. Media without a still picture is skipped.
 */
export function storyImageUrls(
	media: readonly { kind: string; poster?: string; url: string }[]
): string[] {
	return media.flatMap((item) => {
		const still = item.kind === "image" ? item.url : item.poster;
		return still ? [still] : [];
	});
}

/** ISO form of a date string, or undefined when it is not a real date. */
function isoDate(value: string | undefined): string | undefined {
	if (!value) {
		return;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

/** Origin of a URL, or undefined when it does not parse. */
function originOf(url: string): string | undefined {
	try {
		const parsed = new URL(url);
		return HTTP_URL.test(parsed.href) ? parsed.origin : undefined;
	} catch {
		return;
	}
}

/**
 * NewsArticle structured data of a news item page, from the story's own
 * fields only: headline, dates, pictures when it has any, the outlet as the
 * author and source organization, and Update Night as the publisher. An
 * article compiled here names Update Night as the author and lists all its
 * sources. Fields the story lacks are left out rather than made up.
 */
export function newsArticleJsonLd(input: NewsArticleInput) {
	const url = absoluteUrl(input.path);
	const datePublished = isoDate(input.postedAt);
	const modified = isoDate(input.updatedAt);
	// A modified date before the published one is bad data: use the published.
	const dateModified =
		modified && datePublished && modified >= datePublished
			? modified
			: datePublished;
	const images = [
		...new Set(input.images.filter((image) => HTTP_URL.test(image))),
	];
	const outletName = input.outletName.trim();
	// The outlet wrote the story: it is the author and the source organization.
	const outlet = outletName
		? {
				"@type": "Organization",
				name: outletName,
				url: originOf(input.sourceUrl),
			}
		: undefined;
	const updateNight = {
		"@type": "Organization",
		"@id": `${SITE_URL}/#organization`,
		name: SITE_NAME,
		url: SITE_URL,
	};
	const compiledFrom = [
		...new Set(input.compiledFrom?.filter((source) => HTTP_URL.test(source))),
	];
	const writer = compiledFrom.length > 0 ? updateNight : outlet;
	const source = HTTP_URL.test(input.sourceUrl) ? input.sourceUrl : undefined;
	return {
		"@context": "https://schema.org",
		"@type": "NewsArticle",
		headline: clampDescription(input.title, NEWS_HEADLINE_MAX) ?? input.title,
		description: input.summary?.trim() || undefined,
		url,
		mainEntityOfPage: { "@type": "WebPage", "@id": url },
		datePublished,
		dateModified,
		image: images.length > 0 ? images : undefined,
		author: writer,
		sourceOrganization: writer,
		publisher: {
			...updateNight,
			logo: { "@type": "ImageObject", url: absoluteUrl(SITE_LOGO) },
		},
		isBasedOn: compiledFrom.length > 0 ? compiledFrom : source,
	};
}

/** NewsArticle plus the News breadcrumb of a news item page. */
export function newsItemJsonLd(input: NewsArticleInput) {
	return [
		newsArticleJsonLd(input),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: "News", path: "/news" },
			{
				name: clampDescription(input.title, NEWS_HEADLINE_MAX) ?? input.title,
				path: input.path,
			},
		]),
	];
}
