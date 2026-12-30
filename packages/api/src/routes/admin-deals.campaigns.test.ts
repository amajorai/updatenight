import { beforeEach, describe, expect, it } from "bun:test";
import {
	CAMPAIGN_ID,
	call,
	campaignDatesError,
	lastCampaignSet,
	type Row,
	resetAdminDeals,
} from "./admin-deals.fixtures.ts";

beforeEach(resetAdminDeals);

describe("admin campaigns", () => {
	it("creates a campaign with invite and reminder 30 and 7 days before the start", async () => {
		const response = await call("/campaigns", {
			method: "POST",
			role: "admin",
			body: {
				slug: "bfcm-2028",
				name: "BFCM 2028",
				startsAt: "2028-11-24T00:00:00.000Z",
				endsAt: "2028-11-28T08:00:00.000Z",
				countries: ["ww", "sg"],
				kinds: ["software", "shop", "shop"],
			},
		});
		expect(response.status).toBe(201);
		const { campaign } = (await response.json()) as { campaign: Row };
		expect(campaign.countries).toEqual(["WW"]);
		expect(campaign.kinds).toEqual(["software", "shop"]);
		expect(campaign.status).toBe("upcoming");
		expect(new Date(campaign.inviteAt as string).toISOString()).toBe(
			"2028-10-25T00:00:00.000Z"
		);
		expect(new Date(campaign.reminderAt as string).toISOString()).toBe(
			"2028-11-17T00:00:00.000Z"
		);
	});

	it("answers 409 for a slug that exists and 400 for bad dates or slug", async () => {
		const base = {
			name: "Again",
			startsAt: "2026-12-11T16:00:00.000Z",
			endsAt: "2026-12-12T16:00:00.000Z",
			countries: ["SG"],
			kinds: ["shop"],
		};
		const post = (body: unknown) =>
			call("/campaigns", { method: "POST", role: "admin", body });
		expect((await post({ ...base, slug: "12-12-2026" })).status).toBe(409);
		expect(
			(
				await post({
					...base,
					slug: "backwards",
					endsAt: "2026-12-01T00:00:00.000Z",
				})
			).status
		).toBe(400);
		expect((await post({ ...base, slug: "Not A Slug" })).status).toBe(400);
		expect(
			(await post({ ...base, slug: "bad-country", countries: ["SGP"] })).status
		).toBe(400);
	});

	it("checks a patch against the stored dates", async () => {
		const tooEarly = await call(`/campaigns/${CAMPAIGN_ID}`, {
			method: "PATCH",
			role: "admin",
			body: { endsAt: "2026-12-01T00:00:00.000Z" },
		});
		expect(tooEarly.status).toBe(400);
		expect(lastCampaignSet).toBeUndefined();
		const ok = await call(`/campaigns/${CAMPAIGN_ID}`, {
			method: "PATCH",
			role: "admin",
			body: { status: "closed", countries: ["my", "sg"] },
		});
		expect(ok.status).toBe(200);
		expect(lastCampaignSet).toEqual({
			status: "closed",
			countries: ["MY", "SG"],
		});
	});

	it("empties the description when a patch sends an empty one", async () => {
		const response = await call(`/campaigns/${CAMPAIGN_ID}`, {
			method: "PATCH",
			role: "admin",
			body: { description: "" },
		});
		expect(response.status).toBe(200);
		expect(lastCampaignSet).toEqual({ description: "" });
	});

	it("rejects an invite after the start", () => {
		expect(
			campaignDatesError({
				startsAt: new Date("2026-12-11T16:00:00.000Z"),
				endsAt: new Date("2026-12-12T16:00:00.000Z"),
				inviteAt: new Date("2026-12-11T17:00:00.000Z"),
				reminderAt: new Date("2026-12-04T16:00:00.000Z"),
			})
		).toBe("inviteAt must not be after startsAt");
	});
});
