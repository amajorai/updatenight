import { describe, expect, test } from "bun:test";
import {
	COMMON_COUNTRIES,
	countryChoices,
	countryLabel,
	type DealFormContext,
	type DealFormState,
	dealFormBody,
	dealFormProblems,
	formatCampaignInstant,
	initialDealForm,
	isoToLocalInput,
	isWorldwideCampaign,
	localInputToIso,
	refusalMessage,
	slotPriceLabel,
} from "./deal-owner-form";

const TOKEN =
	"v1.f.aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.1797091199.sig";
const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const LOCAL_INPUT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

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
			filled({ headline: "  40% off every yearly plan  " })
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
			filled({ worldwide: true, countries: ["SG", "MY"] })
		);
		expect(body.countries).toEqual(["WW"]);
	});

	test("leaves out an empty discount, code and dates", () => {
		const body = dealFormBody(
			TOKEN,
			filled({ discountPercent: " ", code: "  ", startsAt: "", endsAt: "" })
		);
		expect(body).not.toHaveProperty("discountPercent");
		expect(body).not.toHaveProperty("code");
		expect(body).not.toHaveProperty("startsAt");
		expect(body).not.toHaveProperty("endsAt");
	});

	test("does not send a discount that is not a whole number", () => {
		for (const discountPercent of ["12.5", "abc", "-5", "1e2", "1000"]) {
			expect(
				dealFormBody(TOKEN, filled({ discountPercent }))
			).not.toHaveProperty("discountPercent");
		}
	});

	test("sends the opt-in only when it was ticked", () => {
		expect(dealFormBody(TOKEN, filled()).inviteMe).toBe(false);
		expect(dealFormBody(TOKEN, filled({ inviteMe: true })).inviteMe).toBe(true);
	});

	test("sends dates as full instants with a zone", () => {
		const body = dealFormBody(
			TOKEN,
			filled({ startsAt: "2026-12-12T09:00", endsAt: "2026-12-12T18:30" })
		);
		expect(body.startsAt).toMatch(ISO_INSTANT_RE);
		expect(new Date(body.startsAt ?? "").getTime()).toBe(
			new Date("2026-12-12T09:00").getTime()
		);
		expect(new Date(body.endsAt ?? "").getTime()).toBe(
			new Date("2026-12-12T18:30").getTime()
		);
	});
});

describe("date inputs", () => {
	test("round trip an instant through the input value", () => {
		for (const iso of [
			"2026-12-11T16:00:00.000Z",
			"2026-12-12T15:59:00.000Z",
			"2027-01-01T00:00:00.000Z",
		]) {
			const local = isoToLocalInput(iso);
			expect(local).toMatch(LOCAL_INPUT_RE);
			expect(localInputToIso(local)).toBe(iso);
		}
	});

	test("give nothing for an empty or wrong value", () => {
		expect(localInputToIso("")).toBeUndefined();
		expect(localInputToIso("tomorrow")).toBeUndefined();
		expect(localInputToIso("2026-12-12")).toBeUndefined();
		expect(localInputToIso("2026-13-45T99:99")).toBeUndefined();
		expect(isoToLocalInput("not a date")).toBe("");
	});

	test("show a campaign instant in Singapore time", () => {
		expect(formatCampaignInstant("2026-12-11T16:00:00.000Z")).toBe(
			"12 Dec 2026, 00:00"
		);
		expect(formatCampaignInstant("nope")).toBe("");
	});
});

describe("dealFormProblems", () => {
	test("finds nothing wrong with a filled form", () => {
		expect(dealFormProblems(filled(), context())).toEqual({});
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
			context()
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
		expect(dealFormProblems(filled({ kind: "" }), context())).toEqual({});
		expect(
			dealFormProblems(
				filled({ kind: "" }),
				context({ kinds: ["software", "shop"] })
			)
		).toHaveProperty("kind");
	});

	test("takes a worldwide deal without a country", () => {
		expect(
			dealFormProblems(filled({ worldwide: true, countries: [] }), context())
		).toEqual({});
	});

	test("refuses a headline over the limit and a zero discount", () => {
		const problems = dealFormProblems(
			filled({ headline: "x".repeat(121), discountPercent: "0" }),
			context()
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
});
