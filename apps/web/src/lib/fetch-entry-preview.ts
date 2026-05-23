"use server";

export interface FullEntry {
	_id: string;
	body: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
	categories: string[];
	description: string | null;
	discountCode: string | null;
	discountValue: string | null;
	docsUrl: string | null;
	homepageUrl: string | null;
	installSnippet: string | null;
	kind: string;
	name: string;
	ogImage: string | null;
	pricing: string | null;
	pricingNotes: string | null;
	repoUrl: string | null;
	screenshots: string[];
	slug: string;
	tagline: string;
}

export async function fetchEntryPreview(
	entryId: string
): Promise<FullEntry | null> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean returns unknown-shaped document
	const raw = (await Entry.findById(entryId).lean()) as any;
	if (!raw) {
		return null;
	}
	return {
		_id: raw._id.toString(),
		kind: raw.kind,
		slug: raw.slug,
		name: raw.name,
		tagline: raw.tagline,
		description: raw.description ?? null,
		homepageUrl: raw.homepageUrl ?? null,
		repoUrl: raw.repoUrl ?? null,
		docsUrl: raw.docsUrl ?? null,
		installSnippet: raw.installSnippet ?? null,
		categories: raw.categories ?? [],
		pricing: raw.pricing ?? null,
		pricingNotes: raw.pricingNotes ?? null,
		discountCode: raw.discountCode ?? null,
		discountValue: raw.discountValue ?? null,
		screenshots: raw.screenshots ?? [],
		ogImage: raw.ogImage ?? null,
		body: raw.body ?? null,
	};
}
