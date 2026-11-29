import { describe, expect, it } from "bun:test";
import {
	blogDealPosts,
	campaignFamilies,
	codesIn,
	countryFromHost,
	currencyCountry,
	type DealCampaign,
	detectDeal,
	discoverDealLinks,
	findEndDate,
	isOnSite,
	registrableDomain,
	ruleHeadline,
	tagDealCountries,
	validInCountries,
} from "./deals-rules.ts";
import { htmlToText } from "./page-text.ts";

const TWELVE_TWELVE: DealCampaign = {
	slug: "12-12-2026",
	name: "12.12 2026",
	startsAt: new Date("2026-12-11T16:00:00.000Z"),
	endsAt: new Date("2026-12-12T16:00:00.000Z"),
};

const BFCM: DealCampaign = {
	slug: "bfcm-2027",
	name: "Black Friday and Cyber Monday 2027",
	startsAt: new Date("2027-11-26T00:00:00.000Z"),
	endsAt: new Date("2027-11-30T08:00:00.000Z"),
};

const HOME_PAGE = `<html><body>
<nav>
  <a href="/">Home</a>
  <a href="/features">Features</a>
  <a href="https://www.acme.dev/pricing?ref=nav">Pricing</a>
  <a href="/blog/">Blog</a>
  <a href="https://twitter.com/acme">Twitter</a>
  <a href="http://acme.dev/deals">Old deals</a>
  <a href="/black-friday">Our <b>Black Friday</b> sale</a>
</nav></body></html>`;

const PRICING_1212 = `<html><body>
<section class="banner"><h2>12.12 Sale: 40% off all Pro plans</h2>
<p>Use code TWELVE40 at checkout. Offer ends December 13, 2026.</p></section>
<div class="plan"><h3>Pro</h3><p>US$20 per month. Save 20% with yearly billing.</p></div>
</body></html>`;

const PRICING_PLAIN = `<html><body>
<div class="plan"><h3>Team</h3><p>$12 per seat. Save 20% when billed annually.</p>
<p>Students get 50% off with a valid school email.</p></div>
</body></html>`;

const BLACK_FRIDAY_ENDED = `<html><body>
<h1>Black Friday: 50% off lifetime licences</h1>
<p>Sale ends December 1. Use code BF50.</p>
</body></html>`;

const BLACK_FRIDAY_LONG = `<html><body>
<h1>Black Friday sale: 30% off every plan</h1>
<p>The holiday offer runs until 31 Dec 2026.</p>
</body></html>`;

const BLACK_FRIDAY_UNDATED = `<html><body>
<h1>Black Friday: 25% off the first year</h1>
</body></html>`;

describe("deals link discovery", () => {
	it("finds the pricing, deals and blog pages a home page links to", () => {
		expect(discoverDealLinks(HOME_PAGE, "https://acme.dev/")).toEqual({
			pricing: "https://www.acme.dev/pricing",
			deals: "https://acme.dev/black-friday",
			blog: "https://acme.dev/blog/",
		});
	});

	it("does not take an anchor on the home page as the pricing page", () => {
		const onePage = `<a href="/#pricing">Pricing</a><a href="/#deals">Deals</a>`;
		expect(discoverDealLinks(onePage, "https://acme.dev/")).toEqual({
			pricing: undefined,
			deals: undefined,
			blog: undefined,
		});
	});

	it("keeps to https links on the merchant's own site", () => {
		expect(isOnSite("https://blog.acme.dev/x", "acme.dev")).toBe(true);
		expect(isOnSite("http://acme.dev/x", "acme.dev")).toBe(false);
		expect(isOnSite("https://twitter.com/acme", "acme.dev")).toBe(false);
		expect(registrableDomain("www.shop.com.sg")).toBe("shop.com.sg");
		expect(registrableDomain("app.acme.dev")).toBe("acme.dev");
	});

	it("picks at most two blog posts whose link names a sale", () => {
		const blog = `<a href="/blog/">Blog</a>
<a href="/blog/release-2-0">Release 2.0</a>
<a href="/blog/black-friday-2026">Our biggest sale yet</a>
<a href="/blog/holiday-deals">Holiday deals</a>
<a href="/blog/year-end-sale">Year end</a>`;
		expect(blogDealPosts(blog, "https://acme.dev/blog/")).toEqual([
			"https://acme.dev/blog/black-friday-2026",
			"https://acme.dev/blog/holiday-deals",
		]);
	});
});

describe("deal detection", () => {
	it("finds a 12.12 deal with its percent, code and end date", () => {
		const detection = detectDeal(htmlToText(PRICING_1212), TWELVE_TWELVE);
		expect(detection.status).toBe("deal");
		expect(detection.discountPercent).toBe(40);
		expect(detection.code).toBe("TWELVE40");
		expect(detection.endsAt?.toISOString()).toBe("2026-12-13T23:59:59.000Z");
		expect(detection.families).toContain("double-twelve");
	});

	it("ignores yearly billing and student discounts", () => {
		const detection = detectDeal(htmlToText(PRICING_PLAIN), TWELVE_TWELVE);
		expect(detection.status).toBe("none");
		expect(detection.discountPercent).toBeUndefined();
	});

	it("drops a deal that ends before the campaign starts", () => {
		const detection = detectDeal(htmlToText(BLACK_FRIDAY_ENDED), TWELVE_TWELVE);
		expect(detection.status).toBe("ended");
		expect(detection.endsAt?.toISOString()).toBe("2026-12-01T23:59:59.000Z");
	});

	it("keeps another campaign's deal that runs into this campaign", () => {
		const detection = detectDeal(htmlToText(BLACK_FRIDAY_LONG), TWELVE_TWELVE);
		expect(detection.status).toBe("deal");
		expect(detection.discountPercent).toBe(30);
		expect(detection.endsAt?.toISOString()).toBe("2026-12-31T23:59:59.000Z");
	});

	it("does not count an undated Black Friday deal for 12.12, but does for BFCM", () => {
		const text = htmlToText(BLACK_FRIDAY_UNDATED);
		expect(detectDeal(text, TWELVE_TWELVE).status).toBe("other-campaign");
		expect(detectDeal(text, BFCM).status).toBe("deal");
	});

	it("needs a discount or a code, campaign words alone are not a deal", () => {
		const text = "Happy 12.12! Read our year end review.";
		expect(detectDeal(text, TWELVE_TWELVE).status).toBe("none");
	});

	it("does not read version numbers as 12.12", () => {
		const text = "Version 1.12.12 ships with 20% off build times.";
		expect(detectDeal(text, TWELVE_TWELVE).families).toEqual([]);
	});

	it("reads coupon codes only as upper case tokens", () => {
		expect(codesIn("Use code BLACKFRIDAY50 at checkout")).toEqual([
			"BLACKFRIDAY50",
		]);
		expect(codesIn("Promo code: save-now")).toEqual([]);
		expect(codesIn("Use code at checkout")).toEqual([]);
		expect(codesIn("Write code with AI")).toEqual([]);
	});

	it("reads end dates in several forms, with the nearest year", () => {
		const reference = TWELVE_TWELVE.startsAt;
		expect(findEndDate("Offer valid until 2026-12-15.", reference)).toEqual(
			new Date("2026-12-15T23:59:59.000Z")
		);
		expect(findEndDate("Ends Jan 3", reference)).toEqual(
			new Date("2027-01-03T23:59:59.000Z")
		);
		expect(findEndDate("Sale ends Friday, 12th Dec", reference)).toEqual(
			new Date("2026-12-12T23:59:59.000Z")
		);
		expect(findEndDate("Ends February 30", reference)).toBeUndefined();
		expect(findEndDate("Ends in 3 days", reference)).toBeUndefined();
	});

	it("builds a plain headline", () => {
		expect(ruleHeadline("Acme", { discountPercent: 40, code: "X40Y" })).toBe(
			"40% off Acme with code X40Y"
		);
		expect(ruleHeadline("Acme", { code: "X40Y" })).toBe(
			"Acme deal with code X40Y"
		);
	});
});

describe("campaign families", () => {
	it("takes 12.12 and year end words for 12.12, and BFCM words for BFCM", () => {
		expect([...campaignFamilies(TWELVE_TWELVE)].sort()).toEqual([
			"double-twelve",
			"year-end",
		]);
		expect([...campaignFamilies(BFCM)].sort()).toEqual(["bfcm", "year-end"]);
	});
});

describe("country tagging", () => {
	it("uses the valid in text first", () => {
		expect(
			validInCountries("Offer valid in Singapore and Malaysia only.")
		).toEqual(["SG", "MY"]);
		expect(validInCountries("Available worldwide.")).toEqual(["WW"]);
		expect(
			tagDealCountries({
				validIn: ["SG", "MY"],
				hostname: "acme.co.uk",
				currencyCountry: "GB",
			})
		).toEqual(["SG", "MY"]);
	});

	it("then the country domain, ignoring .io style domains", () => {
		expect(countryFromHost("shop.acme.com.sg")).toBe("SG");
		expect(countryFromHost("acme.co.uk")).toBe("GB");
		expect(countryFromHost("acme.io")).toBeUndefined();
		expect(countryFromHost("acme.ai")).toBeUndefined();
		expect(
			tagDealCountries({
				validIn: [],
				hostname: "acme.my",
				currencyCountry: "SG",
			})
		).toEqual(["MY"]);
	});

	it("then the single local currency, else worldwide", () => {
		expect(currencyCountry("Pro S$29 per month")).toBe("SG");
		expect(currencyCountry("RM 99 a year")).toBe("MY");
		expect(currencyCountry("Pay in USD, EUR, SGD or MYR")).toBeUndefined();
		expect(currencyCountry("Run rm -rf with PHP 8")).toBeUndefined();
		expect(
			tagDealCountries({
				validIn: [],
				hostname: "acme.dev",
				currencyCountry: "SG",
			})
		).toEqual(["SG"]);
		expect(tagDealCountries({ validIn: [], hostname: "acme.dev" })).toEqual([
			"WW",
		]);
	});
});
