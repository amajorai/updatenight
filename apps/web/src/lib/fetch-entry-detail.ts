import { entryPagePath } from "@updatenight/types/entry-path";
import type { NewsMedia } from "@updatenight/types/news";
import type { ItemOrigin } from "@updatenight/types/origin";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	type EntryGithub,
	entryGithub,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
import { serverFetch } from "@/src/lib/server-api";

export interface EntryDetail {
	_id: string;
	body?: {
		gettingStarted?: string;
		keyFeatures?: string[];
		limitations?: string;
		overview?: string;
		useCases?: string;
	} | null;
	brand?: { _id: string; logo?: string; name: string; slug: string } | null;
	categories: string[];
	description?: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	/** Its GitHub repository and star count, for an entry with one. */
	github?: EntryGithub;
	homepageUrl: string;
	installSnippet?: string;
	kind: string;
	/** The entry's own logo, drawn when its maker has none. */
	logo?: string;
	/** Every picture and video of its website and README. */
	media?: NewsMedia[];
	name: string;
	ogImage?: string | null;
	/** "curated" when a person picked it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	priceEstimate?: string;
	pricing: string;
	pricingNotes?: string;
	publishedAt?: string;
	repoUrl?: string;
	screenshots?: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
	tags?: string[];
	uniqueViewCount?: number;
	updatedAt?: string;
	viewCount?: number;
}

interface RawEntry {
	_id: string;
	body?: EntryDetail["body"];
	brand?: RawBrand | null;
	brandId?: string;
	categories?: string[];
	description?: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	github?: { stars?: unknown } | null;
	homepageUrl: string;
	installSnippet?: string;
	kind: string;
	media?: NewsMedia[];
	name: string;
	ogImage?: string | null;
	/** "curated" when a person picked it, "auto" when the automation found it. */
	origin?: ItemOrigin;
	priceEstimate?: string;
	pricing: string;
	pricingNotes?: string;
	publishedAt?: string;
	repoUrl?: string;
	screenshots?: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
	tags?: string[];
	uniqueViewCount?: number;
	updatedAt?: string;
	viewCount?: number;
}

interface RawBrand {
	_id: string;
	logo?: string;
	name: string;
	slug: string;
}

async function loadEntryDetail(
	kind: "tool" | "skill" | "mcp",
	slug: string
): Promise<EntryDetail | null> {
	let raw: RawEntry;
	try {
		// Encoded, so a slug from the URL can not climb to another API route
		// that would be called with the visitor's cookie.
		raw = await serverFetch<RawEntry>(
			`/api/entries/${kind}/${encodeURIComponent(slug)}`
		);
	} catch (error) {
		// Only a 404 means "no such entry"; an API failure must reach the
		// route's error state instead of looking like a missing page.
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
	// A duplicate merged into another entry: its page moves there.
	if (raw.slug !== slug) {
		const kept = entryPagePath({ kind: raw.kind, slug: raw.slug });
		if (kept) {
			permanentRedirect(kept);
		}
	}

	let brand: EntryDetail["brand"] = null;
	if (raw.brand) {
		// The API embeds the brand, so no second round trip is needed.
		brand = {
			_id: raw.brand._id,
			name: raw.brand.name,
			slug: raw.brand.slug,
			logo: raw.brand.logo,
		};
	} else if (raw.brandId) {
		try {
			const rawBrand = await serverFetch<RawBrand>(
				`/api/brands/by-id/${encodeURIComponent(raw.brandId)}`
			);
			brand = {
				_id: rawBrand._id,
				name: rawBrand.name,
				slug: rawBrand.slug,
				logo: rawBrand.logo,
			};
		} catch {
			// non-fatal, proceed without brand
		}
	}

	return {
		_id: raw._id,
		kind: raw.kind,
		slug: raw.slug,
		name: raw.name,
		tagline: raw.tagline,
		description: raw.description,
		homepageUrl: raw.homepageUrl,
		repoUrl: raw.repoUrl,
		github: entryGithub(raw),
		docsUrl: raw.docsUrl,
		installSnippet: raw.installSnippet,
		categories: raw.categories ?? [],
		tags: raw.tags,
		pricing: raw.pricing,
		pricingNotes: raw.pricingNotes,
		priceEstimate: raw.priceEstimate,
		discountCode: raw.discountCode,
		discountValue: raw.discountValue,
		screenshots: raw.screenshots,
		media: raw.media,
		ogImage: raw.ogImage ?? null,
		logo: entryOwnLogo(raw),
		body: raw.body ?? null,
		sponsored: raw.sponsored,
		featured: raw.featured,
		origin: raw.origin,
		publishedAt: raw.publishedAt,
		updatedAt: raw.updatedAt,
		viewCount: raw.viewCount,
		uniqueViewCount: raw.uniqueViewCount,
		brand,
	};
}

/**
 * One entry, read once per request: the page and its generateMetadata both
 * ask for it, and serverFetch does not cache, so without this every view
 * called the API twice.
 */
export const fetchEntryDetail = cache(loadEntryDetail);
