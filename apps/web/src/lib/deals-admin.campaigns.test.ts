import { describe, expect, it } from "bun:test";
import { campaignForm, campaignRow, deal } from "./deals-admin.fixtures.ts";
import {
	campaignToForm,
	countDealsByCampaign,
	slugify,
	validateCampaignForm,
} from "./deals-admin.ts";

describe("campaign form", () => {
	it("builds the request body with default invite and reminder days", () => {
		const result = validateCampaignForm(campaignForm);
		expect(result).toEqual({
			ok: true,
			value: {
				countries: ["SG", "MY"],
				description: "The yearly 12.12 sale.",
				endsAt: "2026-12-12T23:59:59.999Z",
				inviteAt: "2026-11-12T00:00:00.000Z",
				kinds: ["software"],
				name: "12.12 Sale 2026",
				reminderAt: "2026-12-05T00:00:00.000Z",
				slug: "twelve-twelve-2026",
				startsAt: "2026-12-12T00:00:00.000Z",
				status: "upcoming",
			},
		});
	});

	it("leaves an empty description out of the body", () => {
		const result = validateCampaignForm({ ...campaignForm, description: " " });
		expect(result.ok && "description" in result.value).toBe(false);
	});

	it("rejects an end before the start", () => {
		const result = validateCampaignForm({
			...campaignForm,
			endsAt: "2026-12-11",
		});
		expect(result.ok).toBe(false);
		expect(!result.ok && result.errors.endsAt).toBe(
			"The end must be after the start."
		);
	});

	it("rejects invite and reminder days on or after the start", () => {
		const result = validateCampaignForm({
			...campaignForm,
			inviteAt: "2026-12-12",
			reminderAt: "2026-12-13",
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(Object.keys(result.errors).sort()).toEqual([
				"inviteAt",
				"reminderAt",
			]);
		}
	});

	it("keeps explicit invite and reminder days before the start", () => {
		const result = validateCampaignForm({
			...campaignForm,
			inviteAt: "2026-11-01",
			reminderAt: "2026-12-11",
		});
		expect(result.ok && result.value.inviteAt).toBe("2026-11-01T00:00:00.000Z");
		expect(result.ok && result.value.reminderAt).toBe(
			"2026-12-11T00:00:00.000Z"
		);
	});

	it("needs a name, a clean slug, a country and a kind", () => {
		const result = validateCampaignForm({
			...campaignForm,
			countries: ["Singapore"],
			kinds: [],
			name: "  ",
			slug: "Bad Slug",
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(Object.keys(result.errors).sort()).toEqual([
				"countries",
				"kinds",
				"name",
				"slug",
			]);
		}
	});

	it("needs real start and end days", () => {
		const result = validateCampaignForm({
			...campaignForm,
			endsAt: "",
			startsAt: "2026-13-01",
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.errors.startsAt).toBeDefined();
			expect(result.errors.endsAt).toBeDefined();
		}
	});

	it("round-trips a stored campaign through the form", () => {
		const form = campaignToForm(campaignRow);
		expect(form).toMatchObject({
			endsAt: "2026-12-02",
			inviteAt: "2026-10-28",
			reminderAt: "2026-11-20",
			startsAt: "2026-11-27",
		});
		const result = validateCampaignForm(form);
		expect(result.ok && result.value.endsAt).toBe(campaignRow.endsAt);
		expect(result.ok && result.value.inviteAt).toBe(campaignRow.inviteAt);
	});

	it("makes slugs from names", () => {
		expect(slugify("Black Friday 2026")).toBe("black-friday-2026");
		expect(slugify("  12.12 Sale!! ")).toBe("12-12-sale");
		expect(slugify("Café Día")).toBe("cafe-dia");
		expect(slugify(`${"a".repeat(79)} b`)).toBe("a".repeat(79));
	});
});

describe("deal counts", () => {
	it("counts deals per campaign and status", () => {
		const counts = countDealsByCampaign([
			deal({ campaignId: "c1", status: "draft" }),
			deal({ campaignId: "c1", status: "draft" }),
			deal({ campaignId: "c1", status: "published" }),
			deal({ campaignId: "c2", status: "expired" }),
		]);
		expect(counts.get("c1")).toEqual({ draft: 2, expired: 0, published: 1 });
		expect(counts.get("c2")).toEqual({ draft: 0, expired: 1, published: 0 });
		expect(counts.get("c3")).toBeUndefined();
	});
});
