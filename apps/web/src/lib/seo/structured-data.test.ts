import { describe, expect, test } from "bun:test";
import { catalogEntryJsonLd, offersFor, serializeJsonLd } from "../json-ld";
import { SITE_URL } from "../site";
import {
	catalogListJsonLd,
	itemListJsonLd,
	organizationJsonLd,
	publisherJsonLd,
	websiteJsonLd,
	websiteUrl,
} from "./structured-data";

describe("site structured data", () => {
	test("WebSite has a search action on /search?q=", () => {
		const data = websiteJsonLd();
		expect(data["@type"]).toBe("WebSite");
		expect(data.url).toBe(SITE_URL);
		expect(data.potentialAction.target.urlTemplate).toBe(
			`${SITE_URL}/search?q={search_term_string}`
		);
		expect(data.potentialAction["query-input"]).toBe(
			"required name=search_term_string"
		);
		expect(data.publisher["@id"]).toBe(organizationJsonLd()["@id"]);
	});

	test("Organization has an absolute logo and no made up fields", () => {
		const data = organizationJsonLd();
		expect(data.logo.startsWith(SITE_URL)).toBe(true);
		expect(Object.keys(data)).not.toContain("aggregateRating");
	});
});

describe("itemListJsonLd", () => {
	test("numbers items from 1 with absolute URLs", () => {
		const data = itemListJsonLd({
			name: "Tools",
			path: "/tools",
			items: [
				{ name: "A", path: "/tools/a" },
				{ name: "B", path: "/tools/b" },
			],
		});
		expect(data.numberOfItems).toBe(2);
		expect(data.itemListElement).toEqual([
			{
				"@type": "ListItem",
				position: 1,
				name: "A",
				url: `${SITE_URL}/tools/a`,
			},
			{
				"@type": "ListItem",
				position: 2,
				name: "B",
				url: `${SITE_URL}/tools/b`,
			},
		]);
	});

	test("catalog lists link entry pages, encode slugs and cap at 24", () => {
		const entries = Array.from({ length: 30 }, (_, i) => ({
			name: `Lib ${i}`,
			slug: i === 0 ? "a b" : `lib-${i}`,
		}));
		const data = catalogListJsonLd("library", entries);
		expect(data.itemListElement).toHaveLength(24);
		expect(data.url).toBe(`${SITE_URL}/directory?type=components`);
		expect(data.itemListElement[0]?.url).toBe(`${SITE_URL}/libraries/a%20b`);
	});
});

describe("catalog entry offers", () => {
	test("free and open source entries get a zero price offer", () => {
		expect(offersFor("free")).toEqual({
			"@type": "Offer",
			price: "0",
			priceCurrency: "USD",
		});
		expect(offersFor("open-source")?.price).toBe("0");
	});

	test("tiers without a stated price get no offer", () => {
		for (const tier of ["paid", "freemium", "unknown", undefined]) {
			expect(offersFor(tier)).toBeUndefined();
		}
	});

	test("skills are SoftwareApplication with the offer when free", () => {
		const [entry, crumbs] = catalogEntryJsonLd({
			kind: "skill",
			name: "S",
			slug: "s",
			pricing: "free",
		});
		expect(entry).toMatchObject({
			"@type": "SoftwareApplication",
			applicationCategory: "DeveloperApplication",
			offers: { price: "0" },
		});
		expect(crumbs).toMatchObject({
			"@type": "BreadcrumbList",
			itemListElement: [{}, {}, { item: `${SITE_URL}/skills/s` }],
		});
	});

	test("a paid tool has no offers key in the serialized JSON", () => {
		const [entry] = catalogEntryJsonLd({
			kind: "tool",
			name: "T",
			slug: "t",
			pricing: "paid",
		});
		expect(JSON.parse(serializeJsonLd(entry))).not.toHaveProperty("offers");
	});
});

describe("publisherJsonLd", () => {
	test("adds the website as sameAs and a breadcrumb to the page", () => {
		const [org, crumbs] = publisherJsonLd({
			name: "Acme",
			slug: "acme",
			website: "acme.dev",
			logo: "/relative.png",
			description: "",
		});
		expect(org).toMatchObject({
			"@type": "Organization",
			url: `${SITE_URL}/publishers/acme`,
			sameAs: ["https://acme.dev"],
		});
		// A relative or empty value is no usable logo or description.
		expect(org).not.toHaveProperty("logo", "/relative.png");
		expect(JSON.parse(serializeJsonLd(org))).not.toHaveProperty("description");
		expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
	});

	test("websiteUrl keeps a protocol and ignores blanks", () => {
		expect(websiteUrl("https://x.dev")).toBe("https://x.dev");
		expect(websiteUrl("  ")).toBeUndefined();
	});
});
