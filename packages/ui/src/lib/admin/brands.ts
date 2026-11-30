export interface BrandRow {
	_id: string;
	createdAt?: string;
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

export const EMPTY_BRAND_FORM: BrandInput = {
	name: "",
	slug: "",
	website: "",
	description: "",
	verified: false,
};

export function brandToInput(brand: BrandRow): BrandInput {
	return {
		name: brand.name,
		slug: brand.slug,
		website: brand.website ?? "",
		description: brand.description ?? "",
		verified: brand.verified,
	};
}

/**
 * Sends a logo to the API route both apps serve at /api/brands/:slug/logo.
 * Returns the API's error message, or null when the upload worked.
 */
export async function uploadBrandLogo(
	slug: string,
	file: File
): Promise<string | null> {
	const form = new FormData();
	form.append("logo", file);
	const response = await fetch(`/api/brands/${slug}/logo`, {
		method: "POST",
		body: form,
	});
	if (response.ok) {
		return null;
	}
	const body = await response.json();
	return body.error ?? "Upload failed";
}
