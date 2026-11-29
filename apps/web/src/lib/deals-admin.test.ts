import { describe, expect, it } from "bun:test";
import {
	ADMIN_DEALS_MAX_PAGES,
	type AdminCampaignRow,
	type AdminDealRow,
	adminDealsPath,
	adminErrorMessage,
	type CampaignFormValues,
	campaignToForm,
	countDealsByCampaign,
	type DealFormValues,
	dateInputToDate,
	dateInputToEndOfDay,
	dateTimeInputToDate,
	dealFiltersToQuery,
	dealsForBulkAction,
	dealToForm,
	defaultCampaignReminders,
	filterContacts,
	filterDeals,
	formatAdminDate,
	formatCountries,
	nextDealsPage,
	normalizeCountries,
	optOutContactPatch,
	parseDealFilters,
	publicDealPreviewHref,
	publishDealPatch,
	rejectDealPatch,
	slugify,
	toggleCountry,
	unwrapItem,
	unwrapList,
	validateCampaignForm,
	validateDealForm,
} from "./deals-admin.ts";

const campaignForm: CampaignFormValues = {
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

const campaignRow: AdminCampaignRow = {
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

function deal(overrides: Partial<AdminDealRow> = {}): AdminDealRow {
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

const dealForm: DealFormValues = {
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

describe("admin API responses", () => {
	it("names the failure by HTTP status", () => {
		expect(adminErrorMessage({ status: 409 }, "x")).toContain("already used");
		expect(adminErrorMessage({ status: 403 }, "x")).toContain("admin account");
		expect(adminErrorMessage({ status: 500 }, "Could not save.")).toBe(
			"Could not save."
		);
		expect(adminErrorMessage(new Error("boom"), "fallback")).toBe("fallback");
		expect(adminErrorMessage(null, "fallback")).toBe("fallback");
	});

	it("accepts a bare array or the list under its key", () => {
		expect(unwrapList([1, 2], "deals")).toEqual([1, 2]);
		expect(unwrapList({ deals: [3] }, "deals")).toEqual([3]);
	});

	it("turns an unknown shape into an empty list", () => {
		expect(unwrapList({ items: [1] }, "deals")).toEqual([]);
		expect(unwrapList(null, "deals")).toEqual([]);
		expect(unwrapList("oops", "deals")).toEqual([]);
	});

	it("reads one document bare or wrapped", () => {
		expect(unwrapItem({ deal: { _id: "a" } }, "deal")).toEqual({ _id: "a" });
		expect(unwrapItem({ _id: "b" }, "deal")).toEqual({ _id: "b" });
		expect(unwrapItem({ ok: true }, "deal")).toBeNull();
		expect(unwrapItem(undefined, "deal")).toBeNull();
	});
});

describe("dates", () => {
	it("reads date inputs as UTC days and rejects impossible days", () => {
		expect(dateInputToDate("2026-12-12")?.toISOString()).toBe(
			"2026-12-12T00:00:00.000Z"
		);
		expect(dateInputToDate("2026-02-30")).toBeNull();
		expect(dateInputToDate("12/12/2026")).toBeNull();
	});

	it("lets an end day run to its last millisecond", () => {
		expect(dateInputToEndOfDay("2026-12-12")?.toISOString()).toBe(
			"2026-12-12T23:59:59.999Z"
		);
	});

	it("reads datetime inputs as UTC and rejects bad times", () => {
		expect(dateTimeInputToDate("2026-12-12T10:30")?.toISOString()).toBe(
			"2026-12-12T10:30:00.000Z"
		);
		expect(dateTimeInputToDate("2026-12-12T25:00")).toBeNull();
	});

	it("prints dates as UTC days", () => {
		expect(formatAdminDate("2026-12-12T23:59:59.999Z")).toBe("12 Dec 2026");
		expect(formatAdminDate(undefined)).toBe("None");
		expect(formatAdminDate("not a date")).toBe("None");
	});

	it("defaults invites to 30 days and reminders to 7 days before the start", () => {
		expect(defaultCampaignReminders("2026-12-12")).toEqual({
			inviteAt: "2026-11-12",
			reminderAt: "2026-12-05",
		});
		expect(defaultCampaignReminders("")).toEqual({
			inviteAt: "",
			reminderAt: "",
		});
	});
});

describe("countries", () => {
	it("cleans codes and lets Worldwide replace every other country", () => {
		expect(normalizeCountries([" sg", "MY", "SG", "Malaysia"])).toEqual([
			"SG",
			"MY",
		]);
		expect(normalizeCountries(["SG", "ww"])).toEqual(["WW"]);
	});

	it("toggles a picker value with the Worldwide rule", () => {
		expect(toggleCountry(["SG"], "MY")).toEqual(["SG", "MY"]);
		expect(toggleCountry(["SG", "MY"], "SG")).toEqual(["MY"]);
		expect(toggleCountry(["SG", "MY"], "WW")).toEqual(["WW"]);
		expect(toggleCountry(["WW"], "SG")).toEqual(["SG"]);
	});

	it("prints WW as Worldwide", () => {
		expect(formatCountries(["WW"])).toBe("Worldwide");
		expect(formatCountries(["SG", "MY"])).toBe("SG, MY");
		expect(formatCountries([])).toBe("None");
	});
});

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

describe("deal filters", () => {
	const deals = [
		deal({ _id: "a", countries: ["SG"], source: "scraped", status: "draft" }),
		deal({ _id: "b", countries: ["WW"], source: "owner", status: "published" }),
		deal({
			_id: "c",
			campaignId: "c2",
			countries: ["MY"],
			source: "admin",
			status: "expired",
		}),
	];

	function ids(filters: Parameters<typeof filterDeals>[1]): string[] {
		return filterDeals(deals, filters).map((item) => item._id);
	}

	it("reads known filters from search params and drops the rest", () => {
		expect(
			parseDealFilters({
				campaign: "c1",
				country: "sg",
				source: "robot",
				status: ["published", "draft"],
			})
		).toEqual({ campaign: "c1", country: "SG", status: "published" });
		expect(parseDealFilters({ country: "Singapore", status: "live" })).toEqual(
			{}
		);
	});

	it("writes the query in a fixed order", () => {
		expect(
			dealFiltersToQuery({ country: "SG", source: "owner", status: "draft" })
		).toBe("?status=draft&source=owner&country=SG");
		expect(dealFiltersToQuery({})).toBe("");
	});

	it("sends only status, campaign and paging to the admin API", () => {
		expect(adminDealsPath({ campaign: "c1", status: "draft" })).toBe(
			"/api/admin/deals?status=draft&campaign=c1&page=1&limit=200"
		);
		expect(adminDealsPath({}, 3)).toBe("/api/admin/deals?page=3&limit=200");
	});

	it("pages until the total is reached", () => {
		expect(nextDealsPage({ deals: [], total: 450 }, 1, 200)).toBe(2);
		expect(nextDealsPage({ deals: [], total: 450 }, 2, 200)).toBe(3);
		expect(nextDealsPage({ deals: [], total: 450 }, 3, 50)).toBeNull();
		expect(nextDealsPage({ deals: [], total: 400 }, 2, 200)).toBeNull();
	});

	it("stops on a bare array, a missing total or the page cap", () => {
		expect(nextDealsPage([], 1, 200)).toBeNull();
		expect(nextDealsPage({ deals: [] }, 1, 200)).toBeNull();
		expect(
			nextDealsPage({ total: 1_000_000 }, ADMIN_DEALS_MAX_PAGES, 200)
		).toBeNull();
	});

	it("filters by status, source and campaign", () => {
		expect(ids({ status: "draft" })).toEqual(["a"]);
		expect(ids({ source: "owner" })).toEqual(["b"]);
		expect(ids({ campaign: "c2" })).toEqual(["c"]);
		expect(ids({})).toEqual(["a", "b", "c"]);
	});

	it("matches a country with its own and worldwide deals", () => {
		expect(ids({ country: "SG" })).toEqual(["a", "b"]);
		expect(ids({ country: "MY" })).toEqual(["b", "c"]);
		expect(ids({ country: "WW" })).toEqual(["b"]);
		expect(ids({ country: "SG", status: "published" })).toEqual(["b"]);
	});
});

describe("deal actions", () => {
	it("builds publish and reject bodies", () => {
		expect(publishDealPatch()).toEqual({ status: "published" });
		expect(rejectDealPatch("draft")).toEqual({
			reject: true,
			status: "draft",
		});
		expect(rejectDealPatch("expired")).toEqual({
			reject: true,
			status: "expired",
		});
	});

	it("skips selected deals that already have the target status", () => {
		const deals = [
			deal({ _id: "a", status: "draft" }),
			deal({ _id: "b", status: "published" }),
			deal({ _id: "c", status: "expired" }),
		];
		expect(dealsForBulkAction(deals, ["a", "b"], "publish")).toEqual(["a"]);
		expect(dealsForBulkAction(deals, ["a", "b", "c"], "expired")).toEqual([
			"a",
			"b",
		]);
		expect(dealsForBulkAction(deals, ["zz"], "draft")).toEqual([]);
	});

	it("links the preview to the deal card on the public page", () => {
		expect(
			publicDealPreviewHref(deal({ _id: "d 1", countries: ["SG"] }), "bfcm")
		).toBe("/deals?campaign=bfcm&country=SG#deal-d%201");
		expect(publicDealPreviewHref(deal({ countries: [] }), undefined)).toBe(
			"/deals#deal-d1"
		);
	});
});

describe("deal edit form", () => {
	it("builds the patch without featured or source fields", () => {
		const result = validateDealForm(dealForm);
		expect(result).toEqual({
			ok: true,
			value: {
				affiliateUrl: "",
				category: "",
				code: "SAVE30",
				countries: ["WW"],
				dealUrl: "https://example.test/deal",
				discountPercent: 30,
				endsAt: "2026-12-12T23:59:00.000Z",
				headline: "30% off the yearly plan",
				kind: "software",
				merchantName: "Example",
				merchantUrl: "https://example.test",
				startsAt: "2026-12-12T00:00:00.000Z",
				status: "draft",
			},
		});
		if (result.ok) {
			expect("featured" in result.value).toBe(false);
			expect("source" in result.value).toBe(false);
			expect("campaignId" in result.value).toBe(false);
		}
	});

	it("sends an empty discount as null so it can be cleared", () => {
		const result = validateDealForm({ ...dealForm, discountPercent: " " });
		expect(result.ok && result.value.discountPercent).toBeNull();
	});

	it("rejects bad discounts, links and dates", () => {
		const result = validateDealForm({
			...dealForm,
			affiliateUrl: "javascript:alert(1)",
			dealUrl: "example.test",
			discountPercent: "12.5",
			endsAt: "2026-12-11T00:00",
			merchantUrl: "ftp://example.test",
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(Object.keys(result.errors).sort()).toEqual([
				"affiliateUrl",
				"dealUrl",
				"discountPercent",
				"endsAt",
				"merchantUrl",
			]);
		}
	});

	it("keeps discounts between 1 and 100", () => {
		for (const value of ["0", "101", "-5", "abc"]) {
			const result = validateDealForm({ ...dealForm, discountPercent: value });
			expect(!result.ok && result.errors.discountPercent).toBe(
				"Use a whole number from 1 to 100."
			);
		}
		expect(validateDealForm({ ...dealForm, discountPercent: "100" }).ok).toBe(
			true
		);
	});

	it("needs a headline and a country", () => {
		const result = validateDealForm({
			...dealForm,
			countries: [],
			headline: " ",
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(Object.keys(result.errors).sort()).toEqual([
				"countries",
				"headline",
			]);
		}
	});

	it("round-trips a stored deal through the form", () => {
		const stored = deal({
			discountPercent: 25,
			sourcePageUrl: "https://x.test",
		});
		const form = dealToForm(stored);
		expect(form.discountPercent).toBe("25");
		expect(form.startsAt).toBe("2026-12-12T00:00");
		const result = validateDealForm(form);
		expect(result.ok && result.value.startsAt).toBe(stored.startsAt);
		expect(result.ok && result.value.endsAt).toBe(stored.endsAt);
	});
});

describe("merchant contacts", () => {
	const contacts = [
		{ _id: "1", bounced: false, optedOut: false },
		{ _id: "2", bounced: true, optedOut: false },
		{ _id: "3", bounced: false, optedOut: true },
		{ _id: "4", bounced: false, complained: true, optedOut: false },
	];

	it("only ever sends optedOut true", () => {
		expect(optOutContactPatch()).toEqual({ optedOut: true });
	});

	it("filters by reachability and flags", () => {
		const ids = (filter: Parameters<typeof filterContacts>[1]) =>
			filterContacts(contacts, filter).map((contact) => contact._id);
		expect(ids("all")).toEqual(["1", "2", "3", "4"]);
		expect(ids("reachable")).toEqual(["1"]);
		expect(ids("opted-out")).toEqual(["3"]);
		expect(ids("bounced")).toEqual(["2"]);
	});
});
