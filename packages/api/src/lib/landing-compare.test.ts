import { describe, expect, test } from "bun:test";
import {
	buildComparison,
	type CompareRow,
	pickComparison,
} from "./landing-compare.ts";

function tool(slug: string, fields: CompareRow = {}): CompareRow {
	return {
		brandId: "b1",
		categories: ["Productivity"],
		github: { pushedAt: "2026-12-20T00:00:00Z", stars: 5000 },
		kind: "tool",
		name: slug,
		pricing: "open-source",
		slug,
		tagline: "A knowledge base and a kanban board",
		tags: ["knowledge-base", "kanban"],
		...fields,
	};
}

describe("comparison data", () => {
	test("one order for both addresses", () => {
		const rows = [tool("zeta"), tool("alpha")];
		const slugs = (pair: string) =>
			pickComparison(pair, rows)?.map((row) => row.slug);
		expect(slugs("alpha-vs-zeta")).toEqual(["alpha", "zeta"]);
		expect(slugs("zeta-vs-alpha")).toEqual(["alpha", "zeta"]);
	});

	test("nothing for a missing, unknown or unrelated tool", () => {
		expect(pickComparison("alpha-vs-zeta", [tool("alpha")])).toBeNull();
		expect(
			pickComparison("alpha-vs-zeta", [
				tool("alpha"),
				tool("zeta", { pricing: "unknown" }),
			])
		).toBeNull();
		expect(
			pickComparison("alpha-vs-zeta", [
				tool("alpha"),
				tool("zeta", { tags: ["typescript"] }),
			])
		).toBeNull();
	});

	test("the facts of both listings, and nothing that is missing", () => {
		const data = buildComparison(
			[
				tool("alpha", {
					body: { keyFeatures: ["Offline"], limitations: "No mobile app." },
					homepageUrl: "https://alpha.example",
				}),
				tool("zeta"),
			],
			[{ _id: "b1", name: "Acme", slug: "acme" }]
		);
		expect(data.pair).toBe("alpha-vs-zeta");
		expect(data.shared).toEqual(["knowledge-base", "kanban"]);
		expect(data.a.keyFeatures).toEqual(["Offline"]);
		expect(data.a.limitations).toBe("No mobile app.");
		expect(data.a.homepageUrl).toBe("https://alpha.example");
		expect(data.a.publisher).toEqual({ name: "Acme", slug: "acme" });
		expect(data.b.keyFeatures).toEqual([]);
		expect(data.b).not.toHaveProperty("homepageUrl");
		expect(data.updatedAt).toBeNull();
	});
});
