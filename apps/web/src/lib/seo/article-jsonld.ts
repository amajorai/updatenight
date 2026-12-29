import { absoluteUrl, breadcrumbJsonLd } from "../json-ld";
import { SITE_URL } from "../site";
import { clampDescription, SITE_NAME } from "./metadata";
import { SITE_LOGO } from "./structured-data";

/** Google shows at most about this many characters of a headline. */
const HEADLINE_MAX = 110;

export interface ArticleJsonLdInput {
	author: { handle: string; name: string };
	/** An https link, or null for an article without a cover. */
	cover: string | null;
	createdAt: string;
	editedAt?: string;
	excerpt: string;
	/** Site path of the article, the canonical one. */
	path: string;
	title: string;
}

/**
 * The structured data of an article's page: the article, from its own words
 * only, by the person who wrote it, and where it sits on the site.
 */
export function articleJsonLd(input: ArticleJsonLdInput) {
	const url = absoluteUrl(input.path);
	const headline = clampDescription(input.title, HEADLINE_MAX) ?? input.title;
	return [
		{
			"@context": "https://schema.org",
			"@type": "Article",
			author: {
				"@type": "Person",
				name: input.author.name,
				url: absoluteUrl(`/people/${encodeURIComponent(input.author.handle)}`),
			},
			dateModified: input.editedAt ?? input.createdAt,
			datePublished: input.createdAt,
			description: input.excerpt.trim() || undefined,
			headline,
			image: input.cover ? [input.cover] : undefined,
			mainEntityOfPage: { "@id": url, "@type": "WebPage" },
			publisher: {
				"@id": `${SITE_URL}/#organization`,
				"@type": "Organization",
				logo: { "@type": "ImageObject", url: absoluteUrl(SITE_LOGO) },
				name: SITE_NAME,
				url: SITE_URL,
			},
			url,
		},
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: headline, path: input.path },
		]),
	];
}
