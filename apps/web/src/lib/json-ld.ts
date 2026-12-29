import { kindListingPath } from "@/src/lib/kind-path";
import { SITE_URL } from "./site";

/**
 * Serialize structured data for a `<script type="application/ld+json">` tag.
 * Entry text comes from scraped sources, so every character that could end
 * the script element or start an HTML comment is written as a JSON unicode
 * escape. JSON parsers read the escapes back as the same characters.
 */
const LINE_SEPARATOR = String.fromCharCode(0x20_28);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x20_29);

export function serializeJsonLd(data: unknown): string {
	return JSON.stringify(data)
		.replace(/</g, "\\u003c")
		.replace(/>/g, "\\u003e")
		.replace(/&/g, "\\u0026")
		.replaceAll(LINE_SEPARATOR, "\\u2028")
		.replaceAll(PARAGRAPH_SEPARATOR, "\\u2029");
}

export interface Crumb {
	name: string;
	path: string;
}

/** Absolute URL on the web host for a site path. */
export function absoluteUrl(path: string): string {
	return path === "/" ? SITE_URL : `${SITE_URL}${path}`;
}

export function breadcrumbJsonLd(crumbs: Crumb[]) {
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: crumbs.map((crumb, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: crumb.name,
			item: absoluteUrl(crumb.path),
		})),
	};
}

/**
 * An Offer only when the pricing tier states the price: free and open source
 * entries cost 0. Paid, freemium and unknown tiers carry no price, so they
 * get no offer at all.
 */
export function offersFor(pricing: string | null | undefined) {
	if (pricing === "free" || pricing === "open-source") {
		return { "@type": "Offer", price: "0", priceCurrency: "USD" } as const;
	}
	return;
}

const HTTP_URL = /^https?:\/\//i;

interface EntryJsonLdInput {
	codeRepository?: string;
	description?: string;
	image?: string;
	name: string;
	/** Offer from a pricing tier that states the price, else none. */
	offers?: ReturnType<typeof offersFor>;
	path: string;
	/** The maker the page names, with its publisher page here. */
	publisher?: { name: string; slug: string } | null;
	/** The entry's own addresses, such as its website and repository. */
	sameAs?: (string | undefined)[];
	/** schema.org type: SoftwareApplication for tools and MCP servers. */
	type: "SoftwareApplication" | "SoftwareSourceCode";
}

export function entryJsonLd(input: EntryJsonLdInput) {
	const base = {
		"@context": "https://schema.org",
		"@type": input.type,
		name: input.name,
		description: input.description,
		url: absoluteUrl(input.path),
		image: input.image ? absoluteUrl(input.image) : undefined,
	};
	if (input.type === "SoftwareApplication") {
		const sameAs = [...new Set(input.sameAs)].filter(
			(url): url is string => url !== undefined && HTTP_URL.test(url)
		);
		return {
			...base,
			applicationCategory: "DeveloperApplication",
			offers: input.offers,
			publisher: input.publisher
				? {
						"@type": "Organization",
						name: input.publisher.name,
						url: absoluteUrl(
							`/publishers/${encodeURIComponent(input.publisher.slug)}`
						),
					}
				: undefined,
			sameAs: sameAs.length > 0 ? sameAs : undefined,
		};
	}
	return { ...base, codeRepository: input.codeRepository };
}

const CATALOG_KINDS = {
	tool: { label: "Tools", path: "/tools", type: "SoftwareApplication" },
	skill: { label: "Skills", path: "/skills", type: "SoftwareApplication" },
	mcp: { label: "MCP servers", path: "/mcp", type: "SoftwareApplication" },
} as const;

/** Entry and breadcrumb structured data for a tool, skill or MCP page. */
export function catalogEntryJsonLd(entry: {
	brand?: { name: string; slug: string } | null;
	homepageUrl?: string;
	kind: keyof typeof CATALOG_KINDS;
	name: string;
	pricing?: string;
	repoUrl?: string;
	slug: string;
	tagline?: string;
}) {
	const kind = CATALOG_KINDS[entry.kind];
	const path = `${kind.path}/${entry.slug}`;
	return [
		entryJsonLd({
			type: kind.type,
			name: entry.name,
			description: entry.tagline,
			path,
			image: `/og/${entry.kind}/${entry.slug}`,
			publisher: entry.brand,
			sameAs: [entry.homepageUrl, entry.repoUrl],
			offers: offersFor(entry.pricing),
		}),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: kind.label, path: kindListingPath(entry.kind) },
			{ name: entry.name, path },
		]),
	];
}
