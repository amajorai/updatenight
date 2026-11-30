// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BrandRow {
	_id: string;
	description?: string;
	entryCount: number;
	logo?: string;
	name: string;
	slug: string;
	verified: boolean;
	website?: string;
}

export interface BrandInput {
	description: string;
	name: string;
	slug: string;
	verified: boolean;
	website: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const RE_NON_SLUG = /[^a-z0-9]+/g;
export const RE_TRIM_DASHES = /^-+|-+$/g;

export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(RE_NON_SLUG, "-")
		.replace(RE_TRIM_DASHES, "");
}

export const EMPTY_FORM: BrandInput = {
	name: "",
	slug: "",
	website: "",
	description: "",
	verified: false,
};

// ---------------------------------------------------------------------------
// Query key
// ---------------------------------------------------------------------------

export const BRANDS_QUERY_KEY = ["admin", "brands"] as const;
