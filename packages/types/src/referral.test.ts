import { describe, expect, it } from "bun:test";
import {
	encodeReferralCookie,
	maskReferralLabel,
	normalizeReferralCode,
	normalizeReferralEmail,
	parseReferralCookie,
	parseReferralPath,
	parseReferralQuery,
	referralLink,
	referralRewardDueAt,
	referralRewardsEnabled,
	referredByValue,
} from "./referral";

describe("referral code format", () => {
	it("accepts a code in its stored form and in upper case", () => {
		expect(normalizeReferralCode("abcd2345")).toBe("abcd2345");
		expect(normalizeReferralCode("ABCD2345")).toBe("abcd2345");
	});

	it("refuses everything that is not exactly a code", () => {
		const refused = [
			"",
			"abcd234",
			"abcd23456",
			"abcd234o",
			"abcd2340",
			"abcd234l",
			"abcd234i",
			"abcd2341",
			"abcd 234",
			" abcd2345",
			"abcd2345\n",
			"abcd-345",
			"abcd234%",
			"../../ab",
			"<script>",
			"ａbcd2345",
			null,
			undefined,
			12_345_678,
			["abcd2345"],
			{ code: "abcd2345" },
		];
		for (const value of refused) {
			expect(normalizeReferralCode(value)).toBeNull();
		}
	});
});

describe("referral query and path values", () => {
	it("reads a code from the query as a share and from the path as an invite", () => {
		expect(parseReferralQuery("abcd2345")).toEqual({
			kind: "code",
			code: "abcd2345",
			source: "share",
		});
		expect(parseReferralPath("ABCD2345")).toEqual({
			kind: "code",
			code: "abcd2345",
			source: "invite",
		});
	});

	it("reads a badge ref as a traffic source", () => {
		expect(parseReferralQuery("badge-harbor-mcp")).toEqual({
			kind: "badge",
			slug: "harbor-mcp",
		});
	});

	it("never takes a badge ref as an invite code", () => {
		expect(parseReferralPath("badge-harbor-mcp")).toBeNull();
	});

	it("refuses malformed, padded and oversized values", () => {
		const refused = [
			"badge-",
			"badge--x",
			"badge-x-",
			"badge-a_b",
			"badge-a/b",
			"badge-a b",
			"abcd2345.share",
			"abcd2345,abcd2345",
			"abcd2345&x=1",
			`badge-${"a".repeat(200)}`,
			"user_123",
			"64f0c0ffee0ddba11c0ffee0",
			["abcd2345"],
			null,
		];
		for (const value of refused) {
			expect(parseReferralQuery(value)).toBeNull();
		}
	});
});

describe("referral cookie", () => {
	it("round-trips every kind of ref", () => {
		const refs = [
			{ kind: "code", code: "abcd2345", source: "invite" },
			{ kind: "code", code: "abcd2345", source: "share" },
			{ kind: "badge", slug: "harbor-mcp" },
		] as const;
		for (const ref of refs) {
			expect(parseReferralCookie(encodeReferralCookie(ref))).toEqual(ref);
		}
	});

	it("accepts only the exact text the server writes", () => {
		const refused = [
			"ABCD2345",
			"abcd2345.SHARE",
			"abcd2345.share.share",
			"abcd2345.invite",
			".share",
			"abcd2345;",
			"abcd2345; Path=/",
			"abcd2345 ",
			"64f0c0ffee0ddba11c0ffee0",
			"badge-",
			"x".repeat(5000),
			"",
			null,
			undefined,
			7,
		];
		for (const value of refused) {
			expect(parseReferralCookie(value)).toBeNull();
		}
	});

	it("stores the code or the badge ref on the user, never the source suffix", () => {
		expect(
			referredByValue({ kind: "code", code: "abcd2345", source: "share" })
		).toBe("abcd2345");
		expect(referredByValue({ kind: "badge", slug: "harbor-mcp" })).toBe(
			"badge-harbor-mcp"
		);
	});
});

describe("email comparison for self-referral", () => {
	it("reduces plus tags, case and Gmail dots to one mailbox", () => {
		expect(normalizeReferralEmail("Ada+promo@Example.com")).toBe(
			"ada@example.com"
		);
		expect(normalizeReferralEmail("a.d.a+x@googlemail.com")).toBe(
			"ada@gmail.com"
		);
		expect(normalizeReferralEmail("ada@gmail.com")).toBe("ada@gmail.com");
	});

	it("keeps dots outside Gmail, where they name different mailboxes", () => {
		expect(normalizeReferralEmail("a.da@example.com")).toBe("a.da@example.com");
	});

	it("gives null for a value that is not an address", () => {
		for (const value of ["", "ada", "@example.com", "ada@", null, 5]) {
			expect(normalizeReferralEmail(value)).toBeNull();
		}
	});
});

describe("labels, dates and the switch", () => {
	it("masks a friend to two letters", () => {
		expect(maskReferralLabel("Maya Lin", "maya@example.com")).toBe("ma•••");
		expect(maskReferralLabel("", "jo.smith@example.com")).toBe("jo•••");
		expect(maskReferralLabel(null, null)).toBe("friend•••");
	});

	it("never puts the whole name or the address in the label", () => {
		const label = maskReferralLabel("Maya", "maya@example.com");
		expect(label).not.toContain("maya");
		expect(label).not.toContain("@");
	});

	it("makes a reward due 14 days after the paid order", () => {
		expect(
			referralRewardDueAt(new Date("2026-11-01T10:00:00.000Z")).toISOString()
		).toBe("2026-11-15T10:00:00.000Z");
	});

	it("switches rewards on for the exact value true only", () => {
		expect(referralRewardsEnabled("true")).toBe(true);
		for (const value of [undefined, "", "1", "yes", "TRUE", "false", "on"]) {
			expect(referralRewardsEnabled(value)).toBe(false);
		}
	});

	it("builds the invite link without a double slash", () => {
		expect(referralLink("https://app.updatenight.com/", "abcd2345")).toBe(
			"https://app.updatenight.com/r/abcd2345"
		);
	});
});
