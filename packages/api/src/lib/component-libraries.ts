import { brandFinder, brandsOfRows } from "./row-brands.ts";

/** The library of a single component, as a card names it. */
export interface ComponentLibraryRef {
	/** The logo of the library's maker, else the library's own logo. */
	logo?: string;
	name: string;
	slug: string;
}

interface LibraryRow {
	_id: unknown;
	brandId?: unknown;
	logo?: string | null;
	name: string;
	slug: string;
}

interface MakerLogoRow {
	_id: unknown;
	logo?: string | null;
}

/**
 * Gives each single component its library as `library`, so a list across
 * libraries can say where every component comes from. Two queries for the
 * whole page (libraries, then their makers' logos), and none for a page
 * without components. A component whose library is gone or unpublished is
 * answered without one.
 */
export async function withComponentLibraries<
	Item extends Record<string, unknown>,
>(
	items: readonly Item[]
): Promise<Array<Item & { library?: ComponentLibraryRef }>> {
	// `componentLibrarySlug` of a single component names its library.
	const slugOf = (item: Item): string | undefined =>
		typeof item.componentLibrarySlug === "string"
			? item.componentLibrarySlug
			: undefined;
	const slugs = [...new Set(items.flatMap((item) => slugOf(item) ?? []))];
	if (slugs.length === 0) {
		return [...items];
	}
	const { Entry } = await import("@updatenight/db");
	const libraries = (await Entry.find({
		kind: "component-library",
		status: "published",
		slug: { $in: slugs },
	})
		.select("name slug brandId logo")
		.lean()) as unknown as LibraryRow[];
	const logoOf = brandFinder(
		await brandsOfRows<MakerLogoRow>(libraries, "logo"),
		(maker) => maker.logo ?? undefined
	);
	const bySlug = new Map(
		libraries.map((library): [string, ComponentLibraryRef] => {
			const logo = logoOf(library.brandId) ?? (library.logo || undefined);
			return [
				library.slug,
				{ name: library.name, slug: library.slug, ...(logo ? { logo } : {}) },
			];
		})
	);
	return items.map((item) => {
		const slug = slugOf(item);
		const library = slug ? bySlug.get(slug) : undefined;
		return library ? { ...item, library } : item;
	});
}
