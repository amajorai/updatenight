import { describe, expect, it } from "bun:test";
import { campaignForm, campaignRow, deal } from "./deals-admin.fixtures.ts";
import {
	campaignToForm,
	changedCampaignPatch,
	countDealsByCampaign,
	slugify,
	validateCampaignForm,
} from "./deals-admin.ts";

/** 12.12 in Singapore: midnight there is 16:00 UTC. */
const singaporeRow = {
	...campaignRow,
	endsAt: "2026-12-12T16:00:00.000Z",
	inviteAt: "2026-11-11T16:00:00.000Z",
	reminderAt: "2026-12-04T16:00:00.000Z",
	startsAt: "2026-12-11T16:00:00.000Z",
};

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

	it("keeps the stored times when only the name changes", () => {
		const form = campaignToForm(singaporeRow);
		const result = validateCampaignForm(
			{ ...form, name: "12.12 again" },
			singaporeRow
		);
		expect(result.ok && result.value).toMatchObject({
			endsAt: singaporeRow.endsAt,
			inviteAt: singaporeRow.inviteAt,
			name: "12.12 again",
			reminderAt: singaporeRow.reminderAt,
			startsAt: singaporeRow.startsAt,
		});
	});

	it("moves only the date whose day was changed", () => {
		const form = campaignToForm(singaporeRow);
		const result = validateCampaignForm(
			{ ...form, endsAt: "2026-12-13", reminderAt: "2026-12-01" },
			singaporeRow
		);
		expect(result.ok && result.value).toMatchObject({
			endsAt: "2026-12-13T23:59:59.999Z",
			inviteAt: singaporeRow.inviteAt,
			reminderAt: "2026-12-01T00:00:00.000Z",
			startsAt: singaporeRow.startsAt,
		});
	});

	it("still refuses a start that moves before the kept invite", () => {
		const form = campaignToForm(singaporeRow);
		const result = validateCampaignForm(
			{ ...form, startsAt: "2026-11-11" },
			singaporeRow
		);
		expect(!result.ok && result.errors.inviteAt).toBe(
			"Invites must go out before the start."
		);
	});

	it("saves a stored invite at the very start, which the API allows", () => {
		const row = { ...singaporeRow, inviteAt: singaporeRow.startsAt };
		const result = validateCampaignForm(campaignToForm(row), row);
		expect(result.ok && result.value.inviteAt).toBe(row.startsAt);
	});

	it("sends an emptied description of a stored campaign", () => {
		const row = { ...singaporeRow, description: "The yearly sale." };
		const form = campaignToForm(row);
		const emptied = validateCampaignForm({ ...form, description: " " }, row);
		expect(emptied.ok && emptied.value.description).toBe("");
		const same = validateCampaignForm(form, row);
		expect(same.ok && same.value.description).toBe("The yearly sale.");
	});

	it("saves only what was changed in the form", () => {
		const form = campaignToForm(singaporeRow);
		function patchOf(changes: Partial<typeof form>) {
			const values = { ...form, ...changes };
			const result = validateCampaignForm(values, singaporeRow);
			return (
				result.ok && changedCampaignPatch(singaporeRow, values, result.value)
			);
		}
		// The status stays out: the calendar job may have moved it meanwhile.
		expect(patchOf({})).toEqual({});
		expect(patchOf({ description: "New words" })).toEqual({
			description: "New words",
		});
		expect(patchOf({ endsAt: "2026-12-13" })).toEqual({
			endsAt: "2026-12-13T23:59:59.999Z",
		});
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
