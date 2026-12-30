import { describe, expect, test } from "bun:test";
import {
	COMMON_COUNTRIES,
	countryChoices,
	countryLabel,
	type DealFormContext,
	type DealFormState,
	dealFormBody,
	dealFormProblems,
	initialDealForm,
	isApiAway,
	isWorldwideCampaign,
	refusalMessage,
	slotPriceLabel,
} from "./deal-owner-form";

const TOKEN =
	"v1.f.aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.1797091199.sig";
const ZONE = "Asia/Singapore";

function context(
	extra: Partial<DealFormContext["campaign"]> = {}
): DealFormContext {
	return {
		merchant: { name: "Acme", url: "https://acme.com/", host: "acme.com" },
		campaign: {
			slug: "12-12-2026",
			name: "12.12",
			startsAt: "2026-12-11T16:00:00.000Z",
			endsAt: "2026-12-12T15:59:59.000Z",
			countries: ["SG", "MY"],
			kinds: ["software"],
			...extra,
		},
		limits: {
			headlineMin: 8,
			headlineMax: 120,
			codeMax: 40,
			urlMax: 2048,
			countriesMax: 30,
			dealsPerMerchantPerCampaign: 5,
		},
		checkoutDomains: ["gumroad.com"],
		submitted: 0,
		remaining: 5,
		slots: [],
	};
}

function filled(extra: Partial<DealFormState> = {}): DealFormState {
	return {
		headline: "40% off every yearly plan",
		discountPercent: "40",
		code: "SAVE40",
		worldwide: false,
		countries: ["SG"],
		startsAt: "",
		endsAt: "",
		dealUrl: "https://acme.com/pricing",
		kind: "software",
		inviteMe: false,
		...extra,
	};
}

describe("initialDealForm", () => {
	test("starts empty, with the campaign's only kind and no opt-in ticked", () => {
		const state = initialDealForm(context());
		expect(state.kind).toBe("software");
		expect(state.inviteMe).toBe(false);
		expect(state.worldwide).toBe(false);
		expect(state.countries).toEqual([]);
		expect(state.headline).toBe("");
	});

	test("leaves the kind open when the campaign takes both, and ticks Worldwide for a worldwide campaign", () => {
		const state = initialDealForm(
			context({ kinds: ["software", "shop"], countries: [] })
		);
		expect(state.kind).toBe("");
		expect(state.worldwide).toBe(true);
	});
});

describe("countries", () => {
	test("offers the campaign's countries, or the common ones for a worldwide campaign", () => {
		expect(countryChoices(["SG", "MY"])).toEqual(["SG", "MY"]);
		expect(countryChoices([])).toEqual([...COMMON_COUNTRIES]);
		expect(countryChoices(["WW"])).toEqual([...COMMON_COUNTRIES]);
		expect(isWorldwideCampaign(["SG"])).toBe(false);
		expect(isWorldwideCampaign(["SG", "WW"])).toBe(true);
	});

	test("names a country, and shows an unknown code as it is", () => {
		expect(countryLabel("SG")).toBe("Singapore");
		expect(countryLabel("WW")).toBe("Worldwide");
		expect(countryLabel("ZZ")).toBe("ZZ");
	});
});

describe("dealFormBody", () => {
	test("sends the deal's own fields and the token, and nothing about the merchant or campaign", () => {
		const body = dealFormBody(
			TOKEN,
			filled({ headline: "  40% off every yearly plan  " }),
			ZONE
		);
		expect(body).toEqual({
			token: TOKEN,
			headline: "40% off every yearly plan",
			discountPercent: 40,
			code: "SAVE40",
			countries: ["SG"],
			dealUrl: "https://acme.com/pricing",
			kind: "software",
			inviteMe: false,
		});
		for (const key of [
			"merchantName",
			"merchantUrl",
			"campaignId",
			"status",
			"source",
			"featured",
		]) {
			expect(body).not.toHaveProperty(key);
		}
	});

	test("sends WW alone for a worldwide deal, whatever was ticked before", () => {
		const body = dealFormBody(
			TOKEN,
			filled({ worldwide: true, countries: ["SG", "MY"] }),
			ZONE
		);
		expect(body.countries).toEqual(["WW"]);
	});

	test("leaves out an empty discount, code and dates", () => {
		const body = dealFormBody(
			TOKEN,
			filled({ discountPercent: " ", code: "  ", startsAt: "", endsAt: "" }),
			ZONE
		);
		expect(body).not.toHaveProperty("discountPercent");
		expect(body).not.toHaveProperty("code");
		expect(body).not.toHaveProperty("startsAt");
		expect(body).not.toHaveProperty("endsAt");
	});

	test("does not send a discount that is not a whole number", () => {
		for (const discountPercent of ["12.5", "abc", "-5", "1e2", "1000"]) {
			expect(
				dealFormBody(TOKEN, filled({ discountPercent }), ZONE)
			).not.toHaveProperty("discountPercent");
		}
	});

	test("sends the opt-in only when it was ticked", () => {
		expect(dealFormBody(TOKEN, filled(), ZONE).inviteMe).toBe(false);
		expect(dealFormBody(TOKEN, filled({ inviteMe: true }), ZONE).inviteMe).toBe(
			true
		);
	});

	test("sends dates typed in the viewer's zone as UTC instants", () => {
		const state = filled({
			startsAt: "2026-12-12T09:00",
			endsAt: "2026-12-12T18:30",
		});
		const inSingapore = dealFormBody(TOKEN, state, ZONE);
		expect(inSingapore.startsAt).toBe("2026-12-12T01:00:00.000Z");
		expect(inSingapore.endsAt).toBe("2026-12-12T10:30:00.000Z");
		const inNewYork = dealFormBody(TOKEN, state, "America/New_York");
		expect(inNewYork.startsAt).toBe("2026-12-12T14:00:00.000Z");
		expect(inNewYork.endsAt).toBe("2026-12-12T23:30:00.000Z");
	});

	test("leaves out dates that are empty or wrong", () => {
		for (const startsAt of ["", "tomorrow", "2026-12-12", "2026-13-45T99:99"]) {
			expect(
				dealFormBody(TOKEN, filled({ startsAt }), ZONE)
			).not.toHaveProperty("startsAt");
		}
	});
});

describe("dealFormProblems", () => {
	test("finds nothing wrong with a filled form", () => {
		expect(dealFormProblems(filled(), context(), ZONE)).toEqual({});
	});

	test("asks for a link that is missing", () => {
		const problems = dealFormProblems(
			filled({ dealUrl: " " }),
			context(),
			ZONE
		);
		expect(problems).toEqual({ dealUrl: "Enter the link to the deal" });
	});

	test("names each field that is wrong", () => {
		const problems = dealFormProblems(
			filled({
				headline: "short",
				discountPercent: "140",
				countries: [],
				dealUrl: "http://acme.com/pricing",
				startsAt: "soon",
			}),
			context(),
			ZONE
		);
		expect(Object.keys(problems).sort()).toEqual([
			"countries",
			"dealUrl",
			"discountPercent",
			"headline",
			"startsAt",
		]);
	});

	test("asks for a kind only when the campaign takes more than one", () => {
		expect(dealFormProblems(filled({ kind: "" }), context(), ZONE)).toEqual({});
		expect(
			dealFormProblems(
				filled({ kind: "" }),
				context({ kinds: ["software", "shop"] }),
				ZONE
			)
		).toHaveProperty("kind");
	});

	test("takes a worldwide deal without a country", () => {
		expect(
			dealFormProblems(
				filled({ worldwide: true, countries: [] }),
				context(),
				ZONE
			)
		).toEqual({});
	});

	test("refuses a headline over the limit and a zero discount", () => {
		const problems = dealFormProblems(
			filled({ headline: "x".repeat(121), discountPercent: "0" }),
			context(),
			ZONE
		);
		expect(problems.headline).toBe("The headline is too long");
		expect(problems).toHaveProperty("discountPercent");
	});
});

describe("copy helpers", () => {
	test("label a slot with the price the server sent", () => {
		expect(
			slotPriceLabel({
				slot: "deal-featured",
				name: "Featured deal",
				priceUsd: 29,
				per: "campaign",
			})
		).toBe("$29 per campaign");
		expect(
			slotPriceLabel({
				slot: "deal-pass",
				name: "Deal Pass",
				priceUsd: 99,
				per: "year",
			})
		).toBe("$99 per year");
	});

	test("explain a refused link without saying why a token failed", () => {
		expect(refusalMessage("expired").title).toBe("This campaign is over");
		expect(refusalMessage("unavailable").title).toContain("not available");
		expect(refusalMessage("invalid")).toEqual(refusalMessage(undefined));
		expect(refusalMessage("bad_signature")).toEqual(refusalMessage("invalid"));
	});

	test("an API that is away says nothing about the link", () => {
		expect([429, 500, 502, 503].every(isApiAway)).toBe(true);
		expect([400, 401, 404, 410].some(isApiAway)).toBe(false);
	});
});
