import { describe, expect, test } from "bun:test";
import {
	type CampaignView,
	canonicalDealsPath,
	compareDeals,
	countdownTo,
	type DealView,
	dealMatchesCountry,
	dealOutbound,
	dealPageText,
	dealsApiPath,
	dealsHref,
	dealsJsonLd,
	effectiveCountry,
	formatCountdown,
	isRepeatView,
	moreCountries,
	orderCountries,
	parseDealFilters,
	parseDealId,
	pickCampaign,
	shareLinks,
	sortDeals,
	splitHeroDeals,
} from "./deals";

const NOW = new Date("2026-12-05T04:00:00.000Z");

function deal(overrides: Partial<DealView> = {}): DealView {
	return {
		_id: "a00000000000000000000001",
		campaignId: "c00000000000000000000001",
		countries: ["SG"],
		createdAt: "2026-12-01T00:00:00.000Z",
		dealUrl: "https://acme.example/deal",
		endsAt: "2026-12-12T15:59:59.000Z",
		featured: "none",
		headline: "40% off the Pro plan",
		kind: "software",
		merchantName: "Acme",
		merchantUrl: "https://acme.example",
		startsAt: "2026-12-01T00:00:00.000Z",
		...overrides,
	};
}

function campaign(overrides: Partial<CampaignView> = {}): CampaignView {
	return {
		_id: "c00000000000000000000001",
		countries: ["SG", "MY"],
		endsAt: "2026-12-12T15:59:59.000Z",
		kinds: ["software", "shop"],
		name: "12.12",
		slug: "12-12-2026",
		startsAt: "2026-12-01T00:00:00.000Z",
		status: "open",
		...overrides,
	};
}

describe("parseDealFilters", () => {
	test("reads every filter and normalizes case", () => {
		expect(
			parseDealFilters({
				campaign: "12-12-2026",
				category: "Dev-Tools",
				country: "my",
				cursor: "abc123",
				kind: "Shop",
			})
		).toEqual({
			campaign: "12-12-2026",
			category: "developer-tools",
			country: "MY",
			cursor: "abc123",
			kind: "shop",
		});
	});

	test("drops malformed values instead of failing", () => {
		expect(
			parseDealFilters({
				campaign: "../admin",
				category: "a b",
				country: "SGP",
				cursor: "<script>",
				kind: "groceries",
			})
		).toEqual({});
	});

	test("takes the first value of a repeated key and ignores blanks", () => {
		expect(parseDealFilters({ country: ["ww", "SG"], kind: "  " })).toEqual({
			country: "WW",
		});
	});
});

describe("dealsHref and dealsApiPath", () => {
	test("leaves the default country out and puts the campaign in the path", () => {
		expect(dealsHref({ country: "SG" })).toBe("/deals");
		expect(dealsHref({ campaign: "12-12-2026", country: "MY" })).toBe(
			"/deals/12-12-2026?country=MY"
		);
	});

	test("reads a category by slug, by name and by its old slug", () => {
		const category = (value: string) =>
			parseDealFilters({ category: value }).category;
		expect(category("developer-tools")).toBe("developer-tools");
		expect(category("Developer Tools")).toBe("developer-tools");
		expect(category("hosting")).toBe("devops-and-cloud");
		expect(category("ai")).toBe("ai-agents");
		expect(category("fashion")).toBe("fashion");
	});

	test("never puts the cursor in a shared URL and keeps a fixed key order", () => {
		expect(
			dealsHref({ category: "ai", country: "WW", cursor: "x1", kind: "shop" })
		).toBe("/deals?country=WW&kind=shop&category=ai");
	});

	test("the API path keeps campaign, country, cursor and limit", () => {
		expect(
			dealsApiPath({ campaign: "12-12-2026", country: "SG", cursor: "x1" }, 10)
		).toBe("/api/deals?campaign=12-12-2026&country=SG&cursor=x1&limit=10");
	});

	test("Singapore is the country when the URL names none", () => {
		expect(effectiveCountry({})).toBe("SG");
		expect(effectiveCountry({ country: "GB" })).toBe("GB");
	});
});

describe("country rules", () => {
	test("Singapore shows Singapore and worldwide deals only", () => {
		expect(dealMatchesCountry(deal({ countries: ["SG"] }), "SG")).toBe(true);
		expect(dealMatchesCountry(deal({ countries: ["WW"] }), "SG")).toBe(true);
		expect(dealMatchesCountry(deal({ countries: ["MY", "ID"] }), "SG")).toBe(
			false
		);
	});

	test("lower-case tags still match", () => {
		expect(dealMatchesCountry(deal({ countries: ["sg"] }), "SG")).toBe(true);
		expect(dealMatchesCountry(deal({ countries: ["ww"] }), "MY")).toBe(true);
	});

	test("Worldwide shows only worldwide deals, no country shows all", () => {
		expect(dealMatchesCountry(deal({ countries: ["SG"] }), "WW")).toBe(false);
		expect(dealMatchesCountry(deal({ countries: ["WW"] }), "WW")).toBe(true);
		expect(dealMatchesCountry(deal({ countries: ["SG"] }), undefined)).toBe(
			true
		);
	});

	test("picker order: Southeast Asia from Singapore, then US and UK, then by name", () => {
		const order = orderCountries(["DE", "WW", "AU", "sg", "zz9", "DE"]);
		expect(order.slice(0, 2)).toEqual(["SG", "MY"]);
		expect(order.indexOf("US")).toBe(order.indexOf("GB") - 1);
		expect(order.indexOf("TL")).toBeLessThan(order.indexOf("US"));
		expect(order.slice(-2)).toEqual(["AU", "DE"]);
		expect(order).not.toContain("WW");
		expect(new Set(order).size).toBe(order.length);
	});

	test("the More menu skips the quick picks and keeps the chosen country", () => {
		expect(moreCountries()).toEqual(["US", "GB", "AU", "IN", "JP"]);
		expect(moreCountries(["DE", "BN", "MY"], "FR")).toEqual([
			"BN",
			"US",
			"GB",
			"AU",
			"FR",
			"DE",
			"IN",
			"JP",
		]);
	});
});

describe("deal order", () => {
	test("hero, pass, featured, then the rest, newest first inside a tier", () => {
		const deals = [
			deal({ _id: "a1", featured: "none", createdAt: "2026-12-03T00:00:00Z" }),
			deal({ _id: "a2", featured: "featured" }),
			deal({ _id: "a3", featured: "none", createdAt: "2026-12-04T00:00:00Z" }),
			deal({ _id: "a4", featured: "pass" }),
			deal({ _id: "a5", featured: "hero" }),
		];
		expect(sortDeals(deals).map((item) => item._id)).toEqual([
			"a5",
			"a4",
			"a2",
			"a3",
			"a1",
		]);
	});

	test("the order does not depend on the input order", () => {
		const a = deal({ _id: "b1" });
		const b = deal({ _id: "b2" });
		expect(sortDeals([a, b])).toEqual(sortDeals([b, a]));
		expect(compareDeals(a, a)).toBe(0);
	});

	test("hero deals go to the banner row, the rest to the grid", () => {
		const { hero, grid } = splitHeroDeals([
			deal({ _id: "c1" }),
			deal({ _id: "c2", featured: "hero" }),
		]);
		expect(hero.map((item) => item._id)).toEqual(["c2"]);
		expect(grid.map((item) => item._id)).toEqual(["c1"]);
	});
});

describe("pickCampaign", () => {
	const open = campaign();
	const ended = campaign({
		_id: "c0",
		endsAt: "2026-12-01T00:00:00.000Z",
		slug: "old",
		startsAt: "2026-11-01T00:00:00.000Z",
	});
	const upcoming = campaign({
		_id: "c2",
		endsAt: "2027-12-01T00:00:00.000Z",
		name: "Black Friday",
		slug: "bfcm-2027",
		startsAt: "2027-11-20T00:00:00.000Z",
		status: "upcoming",
	});

	test("the open campaign by default, skipping one that already ended", () => {
		expect(pickCampaign([upcoming, open, ended], undefined, NOW)?.slug).toBe(
			"12-12-2026"
		);
	});

	test("the next upcoming campaign when none is open", () => {
		expect(pickCampaign([upcoming, ended], undefined, NOW)?.slug).toBe(
			"bfcm-2027"
		);
		expect(pickCampaign([ended], undefined, NOW)).toBeUndefined();
	});

	test("the URL's campaign wins, an unknown slug falls back", () => {
		expect(pickCampaign([open, upcoming], "bfcm-2027", NOW)?.slug).toBe(
			"bfcm-2027"
		);
		expect(pickCampaign([open], "nope", NOW)?.slug).toBe("12-12-2026");
	});

	test("countdown to the start in days, hours and minutes", () => {
		const left = countdownTo("2026-12-06T06:30:00.000Z", NOW);
		expect(left).toEqual({ days: 1, hours: 2, minutes: 30 });
		expect(formatCountdown(left)).toBe("1 day 2 hours");
		expect(countdownTo("2026-01-01T00:00:00.000Z", NOW)).toEqual({
			days: 0,
			hours: 0,
			minutes: 0,
		});
	});
});

describe("deal links", () => {
	test("the affiliate link wins and is marked sponsored", () => {
		expect(
			dealOutbound(deal({ affiliateUrl: "https://aff.example/acme" }))
		).toEqual({ href: "https://aff.example/acme", rel: "sponsored noopener" });
	});

	test("paid deals are sponsored, free ones are not", () => {
		expect(dealOutbound(deal({ featured: "featured" })).rel).toBe(
			"sponsored noopener"
		);
		expect(dealOutbound(deal()).rel).toBe("noopener");
	});

	test("a link that is not http or https never becomes the href", () => {
		const out = dealOutbound(
			deal({
				affiliateUrl: "javascript:alert(1)",
				dealUrl: "https://acme.example/deal",
			})
		);
		expect(out).toEqual({
			href: "https://acme.example/deal",
			rel: "noopener",
		});
		expect(dealOutbound(deal({ dealUrl: "data:text/html,x" })).href).toBe("#");
	});

	test("deal ids from the URL must be object ids", () => {
		expect(parseDealId("A00000000000000000000001")).toBe(
			"a00000000000000000000001"
		);
		expect(parseDealId("123")).toBeUndefined();
	});

	test("share links encode the URL and the text", () => {
		const links = shareLinks(
			"https://app.updatenight.com/deals?country=MY",
			"12.12 & more"
		);
		expect(links.x).toContain(
			"url=https%3A%2F%2Fapp.updatenight.com%2Fdeals%3Fcountry%3DMY"
		);
		expect(links.x).toContain("text=12.12%20%26%20more");
		expect(links.whatsapp).toBe(
			"https://wa.me/?text=12.12%20%26%20more%20https%3A%2F%2Fapp.updatenight.com%2Fdeals%3Fcountry%3DMY"
		);
	});
});

describe("SEO", () => {
	test("filtered and later pages point at the campaign and country page", () => {
		const filters = {
			campaign: "12-12-2026",
			category: "ai",
			country: "MY",
			cursor: "x1",
		};
		expect(canonicalDealsPath(filters)).toBe("/deals/12-12-2026?country=MY");
		expect(isRepeatView(filters)).toBe(true);
		expect(isRepeatView({ country: "MY" })).toBe(false);
	});

	test("JSON-LD is an ItemList of Offers with discount and validThrough", () => {
		const data = dealsJsonLd({
			dealUrl: (item) => `https://app.updatenight.com/deals/x/${item._id}`,
			deals: [
				deal({
					countries: ["SG", "MY"],
					discountPercent: 40,
					entry: { name: "Acme Cloud" },
				}),
				deal({ _id: "a2", countries: ["WW"] }),
			],
			name: "12.12 deals in Singapore",
			url: "https://app.updatenight.com/deals",
		});
		expect(data["@type"]).toBe("ItemList");
		expect(data.numberOfItems).toBe(2);
		const [first, second] = data.itemListElement;
		expect(first?.position).toBe(1);
		expect(first?.item).toMatchObject({
			"@type": "Offer",
			description: "40% off: 40% off the Pro plan",
			eligibleRegion: [
				{ "@type": "Country", name: "SG" },
				{ "@type": "Country", name: "MY" },
			],
			offeredBy: { name: "Acme Cloud", url: "https://acme.example" },
			priceSpecification: { description: "40% off" },
			url: "https://app.updatenight.com/deals/x/a00000000000000000000001",
			validThrough: "2026-12-12T15:59:59.000Z",
		});
		expect(second?.item.eligibleRegion).toBeUndefined();
		expect(second?.item.priceSpecification).toBeUndefined();
	});

	test("a deal page title names the merchant, campaign and discount", () => {
		expect(
			dealPageText(deal({ discountPercent: 40, headline: "Pro plan." }), {
				name: "12.12",
			})
		).toEqual({
			title: "Acme 12.12 deal: 40% off",
			description: "Pro plan. 12.12 deal from Acme, valid until 12 Dec 2026.",
		});
	});

	test("a deal that ends at midnight is valid until the day before", () => {
		expect(
			dealPageText(deal({ endsAt: "2026-12-13T00:00:00.000Z" }), {
				name: "12.12",
			}).description
		).toContain("valid until 12 Dec 2026.");
	});
});
