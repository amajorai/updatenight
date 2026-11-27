import { describe, expect, it } from "bun:test";
import { planCheckoutProducts } from "./plan-products";

const everyProduct = {
	POLAR_PRODUCT_PRO: "pro-yearly",
	POLAR_PRODUCT_PRO_MONTHLY: "pro-monthly",
	POLAR_PRODUCT_STUDIO: "studio-yearly",
	POLAR_PRODUCT_STUDIO_MONTHLY: "studio-monthly",
	POLAR_PRODUCT_TEAM: "team",
	POLAR_PRODUCT_LIFETIME: "lifetime",
	POLAR_PRODUCT_PROJECT_PACK: "project-pack",
	POLAR_PRODUCT_FAST_TRACK: "fast-track",
};

describe("plans the auth checkout plugin sells by slug", () => {
	it("offers Pro and Lifetime only, even with every product configured", () => {
		expect(planCheckoutProducts(everyProduct)).toEqual([
			{ productId: "pro-yearly", slug: "pro" },
			{ productId: "lifetime", slug: "lifetime" },
		]);
	});

	it("has no slug for Studio, Team, the Project Pack or the fast-track fee", () => {
		const slugs = planCheckoutProducts(everyProduct).map(
			(product) => product.slug
		);
		const ids = planCheckoutProducts(everyProduct).map(
			(product) => product.productId
		);

		for (const gone of ["studio", "team", "project-pack", "fast-track"]) {
			expect(slugs).not.toContain(gone);
		}
		for (const id of [
			"studio-yearly",
			"studio-monthly",
			"team",
			"project-pack",
			"fast-track",
		]) {
			expect(ids).not.toContain(id);
		}
	});

	it("leaves out a plan whose product id is missing or blank", () => {
		expect(planCheckoutProducts({})).toEqual([]);
		expect(
			planCheckoutProducts({
				POLAR_PRODUCT_PRO: "  ",
				POLAR_PRODUCT_LIFETIME: "lifetime",
			})
		).toEqual([{ productId: "lifetime", slug: "lifetime" }]);
	});
});
