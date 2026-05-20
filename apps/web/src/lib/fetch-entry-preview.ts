import { createServerFn } from "@tanstack/react-start";

export type FullEntry = {
	_id: string;
	kind: string;
	slug: string;
	name: string;
	tagline: string;
	description: string | null;
	homepageUrl: string | null;
	repoUrl: string | null;
	docsUrl: string | null;
	installSnippet: string | null;
	categories: string[];
	pricing: string | null;
	pricingNotes: string | null;
	discountCode: string | null;
	discountValue: string | null;
	screenshots: string[];
	ogImage: string | null;
	body: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
};

export const fetchEntryPreview = createServerFn({ method: "GET" })
	.inputValidator((data: { entryId: string }) => data)
	.handler(async ({ data }): Promise<FullEntry | null> => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const raw = (await Entry.findById(data.entryId).lean()) as any;
		if (!raw) return null;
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
	});
