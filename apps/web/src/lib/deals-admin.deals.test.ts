import { describe, expect, it } from "bun:test";
import { deal, dealForm } from "./deals-admin.fixtures.ts";
import {
	ADMIN_DEALS_MAX_PAGES,
	adminDealsPath,
	changedDealPatch,
	dealFiltersToQuery,
	dealsForBulkAction,
	dealToForm,
	filterDeals,
	nextDealsPage,
	parseDealFilters,
	publicDealPreviewHref,
	publishDealPatch,
	rejectDealPatch,
	validateDealForm,
} from "./deals-admin.ts";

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
		const result = validateDealForm(dealForm, "UTC");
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
		const result = validateDealForm(
			{ ...dealForm, discountPercent: " " },
			"UTC"
		);
		expect(result.ok && result.value.discountPercent).toBeNull();
	});

	it("rejects bad discounts, links and dates", () => {
		const result = validateDealForm(
			{
				...dealForm,
				affiliateUrl: "javascript:alert(1)",
				dealUrl: "example.test",
				discountPercent: "12.5",
				endsAt: "2026-12-11T00:00",
				merchantUrl: "ftp://example.test",
			},
			"UTC"
		);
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
			const result = validateDealForm(
				{ ...dealForm, discountPercent: value },
				"UTC"
			);
			expect(!result.ok && result.errors.discountPercent).toBe(
				"Use a whole number from 1 to 100."
			);
		}
		expect(
			validateDealForm({ ...dealForm, discountPercent: "100" }, "UTC").ok
		).toBe(true);
	});

	it("needs a headline and a country", () => {
		const result = validateDealForm(
			{ ...dealForm, countries: [], headline: " " },
			"UTC"
		);
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(Object.keys(result.errors).sort()).toEqual([
				"countries",
				"headline",
			]);
		}
	});

	it("sends only the fields the admin changed", () => {
		const stored = deal({ code: "SAVE30", discountPercent: 30 });
		const patchOf = (edit: Partial<typeof dealForm>) => {
			const values = { ...dealToForm(stored, "UTC"), ...edit };
			const result = validateDealForm(values, "UTC");
			return result.ok
				? changedDealPatch(stored, values, result.value, "UTC")
				: result.errors;
		};
		expect(patchOf({})).toEqual({});
		expect(patchOf({ code: "", headline: " Half price " })).toEqual({
			code: "",
			headline: "Half price",
		});
		expect(patchOf({ discountPercent: "" })).toEqual({ discountPercent: null });
	});

	it("round-trips a stored deal through the form", () => {
		const stored = deal({
			discountPercent: 25,
			sourcePageUrl: "https://x.test",
		});
		for (const [zone, startsAt] of [
			["UTC", "2026-12-12T00:00"],
			["Asia/Singapore", "2026-12-12T08:00"],
			["America/New_York", "2026-12-11T19:00"],
		] as const) {
			const form = dealToForm(stored, zone);
			expect(form.discountPercent).toBe("25");
			expect(form.startsAt).toBe(startsAt);
			const result = validateDealForm(form, zone);
			expect(result.ok && result.value.startsAt).toBe(stored.startsAt);
			expect(result.ok && result.value.endsAt).toBe(stored.endsAt);
		}
	});
});
