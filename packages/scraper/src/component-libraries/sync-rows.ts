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
	name: string;
	pricing?: string;
	repoUrl?: string;
	slug: string;
	status?: string;
	tagline?: string;
}

export const LIBRARY_FIELDS =
	"_id slug name status homepageUrl docsUrl repoUrl description tagline pricing componentSource";

export function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === 11_000;
}
