import { JsonLd } from "@/src/components/json-ld";
import { publicFetch } from "@/src/lib/public-api";
import {
	CATALOG_LISTS,
	catalogListJsonLd,
	itemListJsonLd,
	LIST_JSON_LD_LIMIT,
	type ListJsonLdKind,
	type ListNameSlug,
} from "@/src/lib/seo/structured-data";

/**
 * ItemList structured data for a catalog list page, rendered from the list
 * layout so the page file itself stays untouched. The public API only
 * returns published entries. Nothing renders when the API fails or the list
 * is empty.
 */
export async function CatalogListJsonLd({ kind }: { kind: ListJsonLdKind }) {
	let entries: ListNameSlug[] = [];
	try {
		const data = await publicFetch<{ items: ListNameSlug[] }>(
			`/api/entries?${CATALOG_LISTS[kind].api}&limit=${LIST_JSON_LD_LIMIT}&withTotal=false`,
			{ revalidate: 3600 }
		);
		entries = data.items ?? [];
	} catch {
		return null;
	}
	if (entries.length === 0) {
		return null;
	}
	return <JsonLd data={catalogListJsonLd(kind, entries)} />;
}

/**
 * ItemList structured data of the publishers list, from its layout: the
 * tool makers, which the plain list (its canonical) shows.
 */
export async function PublishersListJsonLd() {
	let brands: ListNameSlug[] = [];
	try {
		brands = await publicFetch<ListNameSlug[]>("/api/brands?kind=makers", {
			revalidate: 3600,
		});
	} catch {
		return null;
	}
	if (!Array.isArray(brands) || brands.length === 0) {
		return null;
	}
	const items = brands.slice(0, LIST_JSON_LD_LIMIT).map((brand) => ({
		name: brand.name,
		path: `/publishers/${encodeURIComponent(brand.slug)}`,
	}));
	return (
		<JsonLd
			data={itemListJsonLd({ name: "Publishers", path: "/publishers", items })}
		/>
	);
}
