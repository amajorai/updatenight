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
	kind: string,
	slug: string
): Promise<FullEntry | null> {
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}`,
			{ credentials: "include" }
		);
		if (!res.ok) {
			return null;
		}
		const raw = (await res.json()) as Record<string, unknown>;
		return {
			_id: raw._id as string,
			kind: raw.kind as string,
			slug: raw.slug as string,
			name: raw.name as string,
			tagline: raw.tagline as string,
			description: (raw.description as string | null | undefined) ?? null,
			homepageUrl: (raw.homepageUrl as string | null | undefined) ?? null,
			repoUrl: (raw.repoUrl as string | null | undefined) ?? null,
			docsUrl: (raw.docsUrl as string | null | undefined) ?? null,
			installSnippet: (raw.installSnippet as string | null | undefined) ?? null,
			categories: (raw.categories as string[] | undefined) ?? [],
			pricing: (raw.pricing as string | null | undefined) ?? null,
			pricingNotes: (raw.pricingNotes as string | null | undefined) ?? null,
			discountCode: (raw.discountCode as string | null | undefined) ?? null,
			discountValue: (raw.discountValue as string | null | undefined) ?? null,
			screenshots: (raw.screenshots as string[] | undefined) ?? [],
			ogImage: (raw.ogImage as string | null | undefined) ?? null,
			body: (raw.body as FullEntry["body"] | null | undefined) ?? null,
		};
	} catch {
		return null;
	}
}
