/**
 * The brands that own the rows, each brand once, with the given fields.
 * Rows without a brand are skipped; when no row has one, no query runs.
 */
export async function brandsOfRows<BrandRow>(
	rows: readonly { brandId?: unknown }[],
	fields: string
): Promise<BrandRow[]> {
	const brandIds = [
		...new Set(
			rows.flatMap((row) => (row.brandId ? [String(row.brandId)] : []))
		),
	];
	if (brandIds.length === 0) {
		return [];
	}
	const { Brand } = await import("@updatenight/db");
	return (await Brand.find({ _id: { $in: brandIds } })
		.select(fields)
		.lean()) as unknown as BrandRow[];
}

/**
 * Answers the brand of a row from the brands in hand, each as `show` sends
 * it. Undefined for a row without a brand and for a brand that is gone.
 */
export function brandFinder<BrandRow extends { _id: unknown }, Shown>(
	brands: readonly BrandRow[],
	show: (brand: BrandRow) => Shown
): (brandId: unknown) => Shown | undefined {
	const shown = new Map(
		brands.map((brand) => [String(brand._id), show(brand)])
	);
	return (brandId) => (brandId ? shown.get(String(brandId)) : undefined);
}
