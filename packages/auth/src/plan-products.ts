// The plans the Polar checkout plugin of Better Auth may sell by slug: Pro
// (yearly) and Lifetime. Studio and Team are no longer sold, so they have no
// slug here, whatever product ids the environment still holds for their
// existing subscribers. A plan without a configured product id is left out,
// so its slug answers "Product not found" and no request goes to Polar.

export interface PlanCheckoutProduct {
	productId: string;
	slug: string;
}

const PLAN_PRODUCT_KEYS = [
	["pro", "POLAR_PRODUCT_PRO"],
	["lifetime", "POLAR_PRODUCT_LIFETIME"],
] as const;

export function planCheckoutProducts(
	source: Record<string, string | undefined> = process.env
): PlanCheckoutProduct[] {
	const products: PlanCheckoutProduct[] = [];
	for (const [slug, key] of PLAN_PRODUCT_KEYS) {
		const productId = source[key]?.trim();
		if (productId) {
			products.push({ productId, slug });
		}
	}
	return products;
}
