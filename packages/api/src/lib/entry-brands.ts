import type { EntryBrand } from "@updatenight/types/entry";
import type { ItemOrigin } from "@updatenight/types/origin";
import { withOrigin } from "./item-origin.ts";
import { brandFinder, brandsOfRows } from "./row-brands.ts";

/** What an entry shows of its maker: the fields of EntryBrand. */
export const ENTRY_BRAND_FIELDS = "name slug logo verified";

/** A publisher as the maker lookup reads it. */
export interface EntryBrandRow {
	_id: unknown;
	logo?: string | null;
	name: string;
	slug: string;
	verified?: boolean | null;
}

/** A stored entry: `brandId` names the publisher that makes it. */
interface OwnedEntry {
	brandId?: unknown;
}

/**
 * An entry as the lists answer it: with its maker when it has one, and its
 * `origin` in place of the internal `source`.
 */
export type EntryWithBrand<Entry> = Entry & {
	brand?: EntryBrand;
	origin?: ItemOrigin;
};

/** The one shape of a maker, in the entry lists and in the entry detail. */
export function toEntryBrand(brand: EntryBrandRow): EntryBrand {
	return {
		_id: String(brand._id),
		name: brand.name,
		slug: brand.slug,
		...(brand.logo ? { logo: brand.logo } : {}),
		verified: brand.verified === true,
	};
}

/**
 * The makers of the entries: one publisher query for all of them, and none
 * when no entry has a maker.
 */
export function entryBrandsOf(
	entries: readonly OwnedEntry[]
): Promise<EntryBrandRow[]> {
	return brandsOfRows<EntryBrandRow>(entries, ENTRY_BRAND_FIELDS);
}

/**
 * Gives each entry its maker from `brands` as `brand`. An entry without a
 * maker, or whose publisher is gone, is answered without one. `brandId`
 * stays: clients read it. The internal `source` is swapped for `origin`.
 */
export function withEntryBrandsFrom<Entry extends OwnedEntry>(
	entries: readonly Entry[],
	brands: readonly EntryBrandRow[]
): EntryWithBrand<Entry>[] {
	const makerOf = brandFinder(brands, toEntryBrand);
	return entries.map((stored) => {
		const entry = withOrigin(stored) as EntryWithBrand<Entry>;
		const brand = makerOf(stored.brandId);
		return brand ? { ...entry, brand } : entry;
	});
}

/** The entries of one page with their makers: one publisher query. */
export async function withEntryBrands<Entry extends OwnedEntry>(
	entries: readonly Entry[]
): Promise<EntryWithBrand<Entry>[]> {
	return withEntryBrandsFrom(entries, await entryBrandsOf(entries));
}

function isOwnedEntry(value: unknown): value is OwnedEntry {
	return typeof value === "object" && value !== null;
}

/**
 * Rows that hold an entry under `entryId` (the saves of a library), each
 * held entry with its maker: one publisher query for the whole list. A row
 * whose entry is gone, or was not loaded, is answered as it is.
 */
export async function withHeldEntryBrands<Row extends { entryId?: unknown }>(
	rows: readonly Row[]
): Promise<Row[]> {
	const held = rows.flatMap((row) =>
		isOwnedEntry(row.entryId) ? [row.entryId] : []
	);
	const makerOf = brandFinder(await entryBrandsOf(held), toEntryBrand);
	return rows.map((row) => {
		const entry = row.entryId;
		if (!isOwnedEntry(entry)) {
			return row;
		}
		const brand = makerOf(entry.brandId);
		const held = withOrigin(entry);
		return { ...row, entryId: brand ? { ...held, brand } : held };
	});
}
