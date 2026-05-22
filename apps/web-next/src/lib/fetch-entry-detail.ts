import { Brand, connectMongo, Entry } from "@updatenight/db";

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
	homepageUrl: string;
	installSnippet?: string;
	kind: string;
	name: string;
	ogImage?: string | null;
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
	updatedAt?: string;
}

export async function fetchEntryDetail(
	kind: "tool" | "skill" | "mcp",
	slug: string
): Promise<EntryDetail | null> {
	await connectMongo();

	const rawEntry = (await Entry.findOne({
		kind,
		slug,
		status: "published",
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	}).lean()) as any;
	if (!rawEntry) {
		return null;
	}

	let brand: EntryDetail["brand"] = null;
	if (rawEntry.brandId) {
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawBrand = (await Brand.findById(rawEntry.brandId).lean()) as any;
		if (rawBrand) {
			brand = {
				_id: rawBrand._id.toString(),
				name: rawBrand.name,
				slug: rawBrand.slug,
				logo: rawBrand.logo,
			};
		}
	}

	return {
		_id: rawEntry._id.toString(),
		kind: rawEntry.kind,
		slug: rawEntry.slug,
		name: rawEntry.name,
		tagline: rawEntry.tagline,
		description: rawEntry.description,
		homepageUrl: rawEntry.homepageUrl,
		repoUrl: rawEntry.repoUrl,
		docsUrl: rawEntry.docsUrl,
		installSnippet: rawEntry.installSnippet,
		categories: rawEntry.categories ?? [],
		tags: rawEntry.tags,
		pricing: rawEntry.pricing,
		pricingNotes: rawEntry.pricingNotes,
		priceEstimate: rawEntry.priceEstimate,
		discountCode: rawEntry.discountCode,
		discountValue: rawEntry.discountValue,
		screenshots: rawEntry.screenshots,
		ogImage: rawEntry.ogImage ?? null,
		body: rawEntry.body ?? null,
		sponsored: rawEntry.sponsored,
		featured: rawEntry.featured,
		publishedAt: rawEntry.publishedAt?.toISOString(),
		updatedAt: rawEntry.updatedAt?.toISOString(),
		brand,
	};
}
