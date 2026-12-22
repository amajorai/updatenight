import { describe, expect, it } from "bun:test";
import {
	adminErrorMessage,
	dateInputToDate,
	dateInputToEndOfDay,
	defaultCampaignReminders,
	filterContacts,
	formatAdminDate,
	formatCountries,
	normalizeCountries,
	optOutContactPatch,
	toggleCountry,
	unwrapItem,
	unwrapList,
} from "./deals-admin.ts";
import { refusalInText } from "./two-step/refusal.ts";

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

	it("passes on that the API wants a second step first", () => {
		const text = adminErrorMessage(
			{ digest: "TWO_STEP_CONFIRM;;app,recovery", status: 403 },
			"x"
		);
		expect(text).not.toContain("admin account");
		expect(refusalInText(text)).toMatchObject({
			code: "TWO_STEP_CONFIRM",
			methods: ["app", "recovery"],
		});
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
