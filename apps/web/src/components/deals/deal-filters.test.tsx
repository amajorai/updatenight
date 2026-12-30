import { describe, expect, it } from "bun:test";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import { renderToStaticMarkup } from "react-dom/server";
import { FIXED_CATEGORIES } from "./countries";
import { DealFilters } from "./deal-filters";

const CATEGORY_LINK = /category=([a-z0-9-]+)"[^>]*>([^<]+)</g;

/** The category buttons as [slug, label]. */
function buttons(categories: string[], category?: string): string[][] {
	const html = renderToStaticMarkup(
		<DealFilters
			campaign="12-12-2026"
			campaigns={[]}
			categories={categories}
			filters={{ category }}
			kinds={[]}
		/>
	);
	return [...html.matchAll(CATEGORY_LINK)].map(([, slug = "", label = ""]) => [
		slug,
		label,
	]);
}

describe("DealFilters", () => {
	it("has fixed buttons only for categories of the directory", () => {
		const names = new Map<string, string>(
			CATALOG_CATEGORIES.map(({ name, slug }) => [slug, name])
		);
		expect(buttons([])).toEqual(
			FIXED_CATEGORIES.map((slug) => [slug, names.get(slug) ?? ""])
		);
	});

	it("adds the other categories of the deals once", () => {
		const added = buttons(["fashion", "developer-tools", "databases"]).slice(
			FIXED_CATEGORIES.length
		);
		expect(added).toEqual([
			["databases", "Databases"],
			["fashion", "Fashion"],
		]);
	});
});
