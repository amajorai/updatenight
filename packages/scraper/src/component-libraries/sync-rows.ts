import type { ComponentSource } from "@updatenight/types/entry";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are passed in
export type EntryModel = any;
// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
export type Row = any;

export interface LibraryRow {
	_id: unknown;
	componentSource?: ComponentSource;
	description?: string;
	docsUrl?: string;
	homepageUrl: string;
	/** The library's own logo; its components without one take it. */
	logo?: string | null;
	name: string;
	pricing?: string;
	repoUrl?: string;
	slug: string;
	status?: string;
	tagline?: string;
}

export const LIBRARY_FIELDS =
	"_id slug name status homepageUrl docsUrl repoUrl description tagline pricing componentSource logo";

/**
 * The library's logo for a component that has none of its own, so a new
 * component of a library with a logo is not drawn as a letter tile. A logo
 * the component already has is never replaced.
 */
export function inheritedLogo(
	row: { logo?: unknown } | null | undefined,
	library: { logo?: unknown }
): { logo?: string } {
	const own = typeof row?.logo === "string" ? row.logo.trim() : "";
	const parent = typeof library.logo === "string" ? library.logo.trim() : "";
	return parent && !own ? { logo: parent } : {};
}

export function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === 11_000;
}
