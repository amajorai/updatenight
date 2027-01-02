import { describe, expect, test } from "bun:test";
import {
	buildAlternativesLanding,
	factsDate,
	type LandingEntryRow,
	pickAlternatives,
} from "./landings.ts";

function row(slug: string, fields: Partial<LandingEntryRow> = {}) {
	return {
		kind: "tool",
		slug,
		name: slug.toUpperCase(),
		categories: ["AI Agents"],
		...fields,
	} satisfies LandingEntryRow;
}

describe("alternatives landing data", () => {
	const entry = row("target", {
		brandId: "b1",
		categories: ["Security", "Backend"],
		tags: ["sso", "user-management"],
		repoUrl: "https://github.com/acme/target",
		publishedAt: "2026-01-01T00:00:00Z",
	});
	const close = { categories: ["Security"], tags: entry.tags };

	function landingOf(rows: LandingEntryRow[]) {
		return buildAlternativesLanding({
			kind: "tool",
			entry,
			brands: [{ _id: "b1", name: "Acme", slug: "acme" }],
			picked: pickAlternatives(entry, "tool", rows),
		});
	}

	test("same rule and order as the shared selection, publishers attached", () => {
		const landing = landingOf([
			row("plain", close),
			row("starred", {
				...close,
				_id: "e2",
				brandId: "b1",
				github: { stars: 20, starsCheckedAt: "2026-12-30T00:00:00Z" },
			}),
			row("both-categories", {
				...close,
				categories: ["Backend", "Security"],
			}),
			row("category-only", { categories: ["Security", "Backend"] }),
			row("draft", { ...close, status: "draft" }),
			row("other", { ...close, categories: ["Design"] }),
			row("target", close),
		]);
		expect(landing.items.map((item) => item.slug)).toEqual([
			"both-categories",
			"starred",
			"plain",
		]);
		expect(landing.count).toBe(3);
		expect(landing.indexable).toBe(true);
		expect(landing.similar).toEqual([]);
		expect(landing.updatedAt).toBe("2026-12-30T00:00:00.000Z");
		expect(landing.entry.publisher).toEqual({ name: "Acme", slug: "acme" });
		expect(landing.entry.hasRepo).toBe(true);
		expect(landing.items[1]?.publisher).toEqual({ name: "Acme", slug: "acme" });
		expect(landing.items[1]?.github?.stars).toBe(20);
		expect(landing.items[1]?.shared).toEqual(["sso", "user-management"]);
		expect(landing.items[2]?.publisher).toBeNull();
		expect(landing.items[2]?.hasRepo).toBe(false);
	});

	test("thin below three alternatives, with similar entries named apart", () => {
		const landing = landingOf([
			row("x", close),
			row("loose", { categories: ["Security"] }),
		]);
		expect(landing.count).toBe(1);
		expect(landing.indexable).toBe(false);
		expect(landing.items.map((item) => item.slug)).toEqual(["x"]);
		expect(landing.similar.map((item) => item.slug)).toEqual(["loose"]);
	});

	test("no date without one in the data", () => {
		expect(factsDate([row("a"), row("b")])).toBeNull();
	});
});
