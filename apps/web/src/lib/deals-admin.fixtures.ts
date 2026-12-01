/** Shared fixtures of the deals-admin tests. */
import type {
	AdminCampaignRow,
	AdminDealRow,
	CampaignFormValues,
	DealFormValues,
} from "./deals-admin.ts";

export const campaignForm: CampaignFormValues = {
	countries: ["SG", "MY"],
	description: "  The yearly 12.12 sale.  ",
	endsAt: "2026-12-12",
	inviteAt: "",
	kinds: ["software"],
	name: " 12.12 Sale 2026 ",
	reminderAt: "",
	slug: "twelve-twelve-2026",
	startsAt: "2026-12-12",
	status: "upcoming",
};

export const campaignRow: AdminCampaignRow = {
	_id: "c1",
	countries: ["WW"],
	endsAt: "2026-12-02T23:59:59.999Z",
	inviteAt: "2026-10-28T00:00:00.000Z",
	kinds: ["software", "shop"],
	name: "Black Friday 2026",
	reminderAt: "2026-11-20T00:00:00.000Z",
	slug: "bfcm-2026",
	startsAt: "2026-11-27T00:00:00.000Z",
	status: "open",
};

export function deal(overrides: Partial<AdminDealRow> = {}): AdminDealRow {
	return {
		_id: "d1",
		campaignId: "c1",
		clicks: 0,
		countries: ["SG"],
		dealUrl: "https://example.test/deal",
		endsAt: "2026-12-12T23:59:00.000Z",
		featured: "none",
		headline: "30% off the yearly plan",
		kind: "software",
		merchantName: "Example",
		merchantUrl: "https://example.test",
		source: "scraped",
		startsAt: "2026-12-12T00:00:00.000Z",
		status: "draft",
		...overrides,
	};
}

export const dealForm: DealFormValues = {
	affiliateUrl: "",
	category: "",
	code: " SAVE30 ",
	countries: ["sg", "WW"],
	dealUrl: "https://example.test/deal",
	discountPercent: "30",
	endsAt: "2026-12-12T23:59",
	headline: " 30% off the yearly plan ",
	kind: "software",
	merchantName: "Example",
	merchantUrl: "https://example.test",
	startsAt: "2026-12-12T00:00",
	status: "draft",
};
