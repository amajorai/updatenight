import { describe, expect, it } from "bun:test";
import {
	buildOwnerDeal,
	campaignTakesDeals,
	DealFormError,
	dealFormInput,
	dealUrlProblem,
	type FormCampaign,
	formCountries,
	formIssues,
	formKind,
	formWindow,
	maskEmail,
	siteHost,
} from "./deal-form.ts";

const CAMPAIGN: FormCampaign = {
	_id: "c00000000000000000000001",
	slug: "12-12-2026",
	name: "12.12",
	startsAt: new Date("2026-12-11T16:00:00.000Z"),
	endsAt: new Date("2026-12-12T15:59:59.000Z"),
	countries: ["SG", "MY", "ID"],
	kinds: ["software", "shop"],
	status: "open",
};
const WORLD: FormCampaign = {
	...CAMPAIGN,
	slug: "bfcm-2027",
	name: "BFCM",
	countries: ["WW"],
	kinds: ["software"],
};
const MERCHANT = { name: "Acme", url: "https://www.acme.com/" };

/** The field a call is refused for, or null when it passes. */
function refusedField(run: () => unknown): string | null {
	try {
		run();
		return null;
	} catch (error) {
		if (error instanceof DealFormError) {
			return error.field;
		}
		throw error;
	}
}

function body(overrides: Record<string, unknown> = {}) {
	return dealFormInput.parse({
		headline: "30% off every plan",
		discountPercent: 30,
		code: "SAVE30",
		countries: ["SG"],
		dealUrl: "https://acme.com/pricing",
		kind: "software",
		...overrides,
	});
}

describe("deal link", () => {
	it("takes the merchant's own domain and its subdomains", () => {
		for (const url of [
			"https://acme.com/pricing",
			"https://www.acme.com/deal?utm_source=updatenight",
			"https://shop.acme.com/12-12",
			"https://ACME.com/Pricing",
		]) {
			expect(dealUrlProblem(url, MERCHANT.url)).toBeNull();
		}
	});

	it("takes a known checkout site", () => {
		for (const url of [
			"https://buy.stripe.com/abc123",
			"https://acme.gumroad.com/l/pro",
			"https://acme.lemonsqueezy.com/checkout",
			"https://acme.myshopify.com/discount/SAVE30",
		]) {
			expect(dealUrlProblem(url, MERCHANT.url)).toBeNull();
		}
	});

	it("refuses look-alike and foreign domains", () => {
		for (const url of [
			"https://notacme.com/pricing",
			"https://acme.com.example.net/pricing",
			"https://acme.co/pricing",
			"https://example.net/acme.com",
			"https://example.net/?next=https://acme.com",
			"https://evil-gumroad.com/l/pro",
			"https://gumroad.com.example.net/l/pro",
			"https://stripe.com/acme",
			"https://acme.com./pricing",
		]) {
			expect(dealUrlProblem(url, MERCHANT.url)).toContain("acme.com");
		}
	});

	it("refuses anything that is not a plain https link to a domain", () => {
		for (const url of [
			"http://acme.com/pricing",
			"ftp://acme.com/pricing",
			"javascript:alert(1)",
			"data:text/html,hello",
			"//acme.com/pricing",
			"acme.com/pricing",
			"",
			"https://user:secret@acme.com/pricing",
			"https://acme.com@example.net/",
			"https://acme.com:8443/pricing",
			"https://127.0.0.1/pricing",
			"https://2130706433/",
			"https://[::1]/pricing",
			"https://localhost/pricing",
			`https://acme.com/${"a".repeat(2100)}`,
		]) {
			expect(dealUrlProblem(url, MERCHANT.url)).not.toBeNull();
		}
	});

	it("needs a checkout site when the merchant URL is unusable", () => {
		expect(dealUrlProblem("https://acme.com/pricing", "not a url")).toContain(
			"your own domain"
		);
		expect(dealUrlProblem("https://buy.stripe.com/x", "not a url")).toBeNull();
	});

	it("reads the host of a site without www", () => {
		expect(siteHost("https://www.Acme.com/about")).toBe("acme.com");
		expect(siteHost("https://shop.acme.com")).toBe("shop.acme.com");
		expect(siteHost("nonsense")).toBeNull();
	});
});

describe("deal window", () => {
	it("is the whole campaign when no dates are given", () => {
		expect(formWindow(CAMPAIGN)).toEqual({
			startsAt: CAMPAIGN.startsAt,
			endsAt: CAMPAIGN.endsAt,
		});
		expect(formWindow(CAMPAIGN, null, "")).toEqual({
			startsAt: CAMPAIGN.startsAt,
			endsAt: CAMPAIGN.endsAt,
		});
	});

	it("takes dates inside the campaign, to its exact edges", () => {
		expect(
			formWindow(CAMPAIGN, "2026-12-12T00:00:00+08:00", "2026-12-12T12:00:00Z")
		).toEqual({
			startsAt: CAMPAIGN.startsAt,
			endsAt: new Date("2026-12-12T12:00:00.000Z"),
		});
		expect(
			formWindow(CAMPAIGN, undefined, "2026-12-12T15:59:59.000Z").endsAt
		).toEqual(CAMPAIGN.endsAt);
	});

	it("refuses dates outside the campaign or out of order", () => {
		expect(
			refusedField(() => formWindow(CAMPAIGN, "2026-12-11T15:59:59.000Z"))
		).toBe("startsAt");
		expect(
			refusedField(() =>
				formWindow(CAMPAIGN, undefined, "2026-12-12T16:00:00.000Z")
			)
		).toBe("endsAt");
		expect(
			refusedField(() =>
				formWindow(
					CAMPAIGN,
					"2026-12-12T10:00:00.000Z",
					"2026-12-12T10:00:00.000Z"
				)
			)
		).toBe("endsAt");
		expect(
			refusedField(() =>
				formWindow(
					CAMPAIGN,
					"2026-12-12T10:00:00.000Z",
					"2026-12-12T09:00:00.000Z"
				)
			)
		).toBe("endsAt");
	});

	it("refuses a date without a zone or that is no date", () => {
		for (const value of [
			"2026-12-12",
			"2026-12-12T10:00:00",
			"12 Dec 2026",
			"1797000000000",
			"2026-13-40T10:00:00Z",
			"tomorrow",
		]) {
			expect(refusedField(() => formWindow(CAMPAIGN, value))).toBe("startsAt");
		}
	});
});

describe("deal countries", () => {
	it("takes countries of the campaign, upper case and once", () => {
		expect(formCountries(CAMPAIGN, ["sg", "MY", " sg "])).toEqual(["SG", "MY"]);
	});

	it("makes a worldwide deal worldwide alone", () => {
		expect(formCountries(CAMPAIGN, ["SG", "ww"])).toEqual(["WW"]);
		expect(formCountries(WORLD, ["WW"])).toEqual(["WW"]);
	});

	it("refuses a country the campaign does not run in", () => {
		expect(refusedField(() => formCountries(CAMPAIGN, ["SG", "US"]))).toBe(
			"countries"
		);
	});

	it("takes any country in a worldwide campaign", () => {
		expect(formCountries(WORLD, ["US", "DE"])).toEqual(["US", "DE"]);
		expect(formCountries({ ...WORLD, countries: [] }, ["JP"])).toEqual(["JP"]);
	});

	it("refuses none and anything that is not a code", () => {
		for (const list of [[], [" "], ["SGP"], ["S"], ["S1"], ["Singapore"]]) {
			expect(refusedField(() => formCountries(CAMPAIGN, list))).toBe(
				"countries"
			);
		}
	});
});

describe("deal kind", () => {
	it("uses the only kind of a campaign", () => {
		expect(formKind(WORLD)).toBe("software");
		expect(formKind(WORLD, "software")).toBe("software");
	});

	it("needs a choice when the campaign takes both", () => {
		expect(formKind(CAMPAIGN, "shop")).toBe("shop");
		expect(refusedField(() => formKind(CAMPAIGN))).toBe("kind");
	});

	it("refuses a kind the campaign does not take", () => {
		expect(refusedField(() => formKind(WORLD, "shop"))).toBe("kind");
	});
});

describe("form body", () => {
	it("drops what the server decides", () => {
		const parsed = dealFormInput.parse({
			headline: "30% off every plan",
			countries: ["SG"],
			dealUrl: "https://acme.com/pricing",
			merchantName: "Somebody Else",
			merchantUrl: "https://example.net",
			campaignId: "f".repeat(24),
			status: "published",
			source: "admin",
			featured: "hero",
			sponsorshipId: "e".repeat(24),
			token: "a-token",
		});
		expect(Object.keys(parsed).sort()).toEqual([
			"countries",
			"dealUrl",
			"headline",
		]);
	});

	it("names the field of each length or type problem", () => {
		const result = dealFormInput.safeParse({
			headline: "Hi",
			discountPercent: 101,
			code: "X".repeat(41),
			countries: [],
			dealUrl: "",
			kind: "hardware",
		});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(Object.keys(formIssues(result.error)).sort()).toEqual([
				"code",
				"countries",
				"dealUrl",
				"discountPercent",
				"headline",
				"kind",
			]);
		}
	});

	it("refuses a discount that is not a whole percent from 1 to 100", () => {
		for (const discountPercent of [0, -5, 100.5, 12.5, 101, "30", Number.NaN]) {
			expect(
				dealFormInput.safeParse({
					headline: "30% off every plan",
					countries: ["SG"],
					dealUrl: "https://acme.com/pricing",
					discountPercent,
				}).success
			).toBe(false);
		}
		expect(body({ discountPercent: 100 }).discountPercent).toBe(100);
		expect(body({ discountPercent: null }).discountPercent).toBeNull();
	});

	it("refuses a headline over the limit", () => {
		expect(
			dealFormInput.safeParse({
				headline: "a".repeat(121),
				countries: ["SG"],
				dealUrl: "https://acme.com/pricing",
			}).success
		).toBe(false);
	});
});

describe("owner deal", () => {
	it("takes the merchant and the campaign from the link, never from the body", () => {
		const deal = buildOwnerDeal(body(), CAMPAIGN, MERCHANT);
		expect(deal).toEqual({
			campaignId: CAMPAIGN._id,
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			kind: "software",
			countries: ["SG"],
			headline: "30% off every plan",
			discountPercent: 30,
			code: "SAVE30",
			dealUrl: "https://acme.com/pricing",
			startsAt: CAMPAIGN.startsAt,
			endsAt: CAMPAIGN.endsAt,
		});
	});

	it("leaves out an empty code and discount", () => {
		const deal = buildOwnerDeal(
			body({ code: "  ", discountPercent: null }),
			CAMPAIGN,
			MERCHANT
		);
		expect("code" in deal).toBe(false);
		expect("discountPercent" in deal).toBe(false);
	});

	it("puts a headline on one line and refuses control characters", () => {
		expect(
			buildOwnerDeal(
				body({ headline: "30%   off \t every   plan" }),
				CAMPAIGN,
				MERCHANT
			).headline
		).toBe("30% off every plan");
		expect(
			refusedField(() =>
				buildOwnerDeal(
					body({ headline: "30% off\u0000 every plan" }),
					CAMPAIGN,
					MERCHANT
				)
			)
		).toBe("headline");
		expect(
			refusedField(() =>
				buildOwnerDeal(
					body({ headline: "30% off\u001b[31m every plan" }),
					CAMPAIGN,
					MERCHANT
				)
			)
		).toBe("headline");
	});

	it("refuses a code with markup or odd characters", () => {
		for (const code of ["<b>SAVE</b>", "SAVE;30", "-SAVE", "SAVE\n30", "a=b"]) {
			expect(
				refusedField(() => buildOwnerDeal(body({ code }), CAMPAIGN, MERCHANT))
			).toBe("code");
		}
		expect(
			buildOwnerDeal(body({ code: "BF-2026 50%+" }), CAMPAIGN, MERCHANT).code
		).toBe("BF-2026 50%+");
	});

	it("names the link when it is off the merchant's domain", () => {
		expect(
			refusedField(() =>
				buildOwnerDeal(
					body({ dealUrl: "https://example.net/acme" }),
					CAMPAIGN,
					MERCHANT
				)
			)
		).toBe("dealUrl");
	});
});

describe("campaign state", () => {
	const during = new Date("2026-12-01T00:00:00.000Z");

	it("takes deals while open or upcoming and not ended", () => {
		expect(campaignTakesDeals(CAMPAIGN, during)).toBe(true);
		expect(
			campaignTakesDeals({ ...CAMPAIGN, status: "upcoming" }, during)
		).toBe(true);
	});

	it("stops at the end and when closed", () => {
		expect(campaignTakesDeals(CAMPAIGN, CAMPAIGN.endsAt)).toBe(false);
		expect(campaignTakesDeals({ ...CAMPAIGN, status: "closed" }, during)).toBe(
			false
		);
	});
});

describe("masked address", () => {
	it("shows the first character and the domain", () => {
		expect(maskEmail("deals@acme.com")).toBe("d***@acme.com");
		expect(maskEmail("x@acme.com")).toBe("x***@acme.com");
		expect(maskEmail("no-at-sign")).toBe("***");
		expect(maskEmail("@acme.com")).toBe("***");
	});
});
