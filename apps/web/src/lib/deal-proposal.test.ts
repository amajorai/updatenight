import { describe, expect, test } from "bun:test";
import { initialDealForm } from "./deal-owner-form";
import {
	type DealProposals,
	isOneDaySale,
	lastMoment,
	merchantProblems,
	moveToCampaign,
	type ProposalCampaign,
	placesText,
	proposalBody,
	proposalContext,
	submissionState,
	submitHref,
} from "./deal-proposal";

const ZONE = "Asia/Singapore";
const ACME = { name: " Acme ", url: " https://www.acme.com/ " };

function campaign(extra: Partial<ProposalCampaign> = {}): ProposalCampaign {
	return {
		slug: "bfcm-2027",
		name: "Black Friday",
		startsAt: "2027-11-26T00:00:00.000Z",
		endsAt: "2027-11-30T08:00:00.000Z",
		countries: ["WW"],
		kinds: ["software", "shop"],
		submitted: 1,
		remaining: 4,
		...extra,
	};
}

const OVERVIEW: DealProposals = {
	campaigns: [campaign()],
	checkoutDomains: ["gumroad.com"],
	limits: {
		headlineMin: 8,
		headlineMax: 120,
		codeMax: 40,
		urlMax: 2048,
		countriesMax: 30,
		dealsPerMerchantPerCampaign: 5,
	},
	proposals: [],
};

describe("calendar texts", () => {
	test("names the places of a sale", () => {
		expect(placesText([])).toBe("Worldwide");
		expect(placesText(["WW"])).toBe("Worldwide");
		expect(placesText(["SG"])).toBe("Singapore");
		expect(placesText(["SG", "MY"])).toBe("Singapore and Malaysia");
		expect(placesText(["SG", "MY", "ID", "TH"])).toBe(
			"Singapore, Malaysia and 2 more"
		);
	});

	test("knows a sale of one day and the last moment of a sale", () => {
		expect(isOneDaySale(campaign())).toBe(false);
		expect(
			isOneDaySale({
				startsAt: "2027-12-11T16:00:00.000Z",
				endsAt: "2027-12-12T16:00:00.000Z",
			})
		).toBe(true);
		expect(lastMoment("2027-12-12T16:00:00.000Z")).toBe(
			"2027-12-12T15:59:59.999Z"
		);
		expect(lastMoment("soon")).toBe("soon");
	});

	test("says when submissions open", () => {
		const season = {
			submissionsOpenAt: "2027-10-27T00:00:00.000Z",
			takesProposals: false,
		};
		expect(submissionState(season, Date.parse("2027-01-01"))).toBe("later");
		expect(submissionState(season, Date.parse("2027-10-28"))).toBe("soon");
		expect(
			submissionState({ ...season, takesProposals: true }, Date.now())
		).toBe("open");
	});

	test("links the form, with the sale when one is given", () => {
		expect(submitHref()).toBe("/deals/submit");
		expect(submitHref("12-12-2027")).toBe("/deals/submit?campaign=12-12-2027");
	});
});

describe("a member's proposal", () => {
	test("needs a name and an https website", () => {
		expect(
			Object.keys(merchantProblems({ name: " ", url: "acme.com" }))
		).toEqual(["merchantName", "merchantUrl"]);
		expect(merchantProblems(ACME)).toEqual({});
	});

	test("sends the sale and the merchant, and no token or mail consent", () => {
		const context = proposalContext(OVERVIEW, campaign(), ACME);
		expect(context.merchant.host).toBe("acme.com");
		const body = proposalBody(
			"bfcm-2027",
			ACME,
			{
				...initialDealForm(context),
				headline: "40% off every plan",
				dealUrl: "https://acme.com/pricing",
				kind: "software",
			},
			ZONE
		);
		expect(body).toEqual({
			campaign: "bfcm-2027",
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			headline: "40% off every plan",
			countries: ["WW"],
			dealUrl: "https://acme.com/pricing",
			kind: "software",
		});
	});

	test("keeps the texts when another sale is picked", () => {
		const context = proposalContext(
			OVERVIEW,
			campaign({ countries: ["SG"], kinds: ["shop"] }),
			ACME
		);
		const moved = moveToCampaign(
			{
				...initialDealForm(context),
				headline: "40% off every plan",
				worldwide: true,
				startsAt: "2027-11-26T10:00",
				kind: "software",
			},
			context
		);
		expect(moved).toMatchObject({
			headline: "40% off every plan",
			worldwide: false,
			startsAt: "",
			kind: "shop",
		});
	});
});
