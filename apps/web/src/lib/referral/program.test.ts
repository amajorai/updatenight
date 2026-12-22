import { describe, expect, it } from "bun:test";
import {
	encodeCachedShareRef,
	friendNote,
	inviteBannerVisible,
	inviteShareLinks,
	moonCounts,
	parseBannerClosedAt,
	parseCachedShareRef,
	type ReferralFriend,
	referralCopy,
} from "./program.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 30, 12);
const ALL_ON = { discountReady: true, rewardsEnabled: true };
const ALL_OFF = { discountReady: false, rewardsEnabled: false };

function everyWord(copy: ReturnType<typeof referralCopy>): string {
	return [
		copy.title,
		copy.intro,
		copy.shareText,
		copy.finePrint ?? "",
		...(copy.steps ?? []).flatMap((step) => [step.title, step.text]),
	].join(" ");
}

describe("the copy promises only what is switched on", () => {
	it("promises nothing while the discount and the rewards are off", () => {
		const copy = referralCopy(ALL_OFF);
		expect(copy.title).toBe("Invite friends");
		expect(copy.steps).toBeNull();
		expect(copy.finePrint).toBeNull();
		const words = everyWord(copy).toLowerCase();
		expect(words).not.toContain("free");
		expect(words).not.toContain("get a month");
		expect(words).toContain("not switched on yet");
	});

	it("mentions the friend's free month only while the discount is set up", () => {
		const copy = referralCopy({ discountReady: true, rewardsEnabled: false });
		expect(copy.title).toBe("Invite friends");
		expect(copy.shareText).toContain("your first month of Pro is free");
		expect(copy.intro).toContain("Free months for you are not switched on yet");
		expect(copy.steps).toBeNull();
		expect(everyWord(copy)).not.toContain("you get a month");
	});

	it("mentions the referrer's month only while rewards are enabled", () => {
		const copy = referralCopy({ discountReady: false, rewardsEnabled: true });
		expect(copy.intro).toContain("you get a month of Pro free");
		expect(copy.shareText).not.toContain("free");
		expect(everyWord(copy)).not.toContain("first month is free");
		expect(copy.steps).toHaveLength(3);
	});

	it("says give a month, get a month when both are on, with the real numbers", () => {
		const copy = referralCopy(ALL_ON);
		expect(copy.title).toBe("Give a month, get a month");
		expect(copy.intro).toContain("14 days");
		const steps = (copy.steps ?? []).map((step) => step.text).join(" ");
		expect(steps).toContain("next 60 days");
		expect(steps).toContain("14 days after their first payment");
		expect(steps).toContain("up to 12 a year");
		expect(copy.finePrint).toContain("refunded");
	});

	it("uses no em dash anywhere", () => {
		for (const flags of [
			ALL_ON,
			ALL_OFF,
			{ discountReady: true, rewardsEnabled: false },
			{ discountReady: false, rewardsEnabled: true },
		]) {
			expect(everyWord(referralCopy(flags))).not.toContain("—");
		}
	});
});

describe("friendNote", () => {
	const friend = (extra: Partial<ReferralFriend>): ReferralFriend => ({
		id: "1",
		label: "ma•••",
		status: "pending",
		joinedAt: "2026-11-01T00:00:00.000Z",
		...extra,
	});

	it("describes each status", () => {
		expect(friendNote(friend({}), ALL_ON, "UTC")).toBe("Signed up");
		expect(
			friendNote(
				friend({
					status: "qualified",
					rewardDueAt: "2026-12-05T08:00:00.000Z",
				}),
				ALL_ON,
				"UTC"
			)
		).toBe("Paid, your month is due from 5 Dec");
		expect(
			friendNote(
				friend({ status: "rewarded", rewardedAt: "2026-11-20T23:30:00.000Z" }),
				ALL_ON,
				"UTC"
			)
		).toBe("Free month added 20 Nov");
		expect(friendNote(friend({ status: "rejected" }), ALL_ON, "UTC")).toBe(
			"Not counted"
		);
		expect(
			friendNote(
				friend({ status: "rejected", reason: "refunded" }),
				ALL_ON,
				"UTC"
			)
		).toBe("Not counted, the payment was refunded");
		expect(
			friendNote(
				friend({ status: "rejected", reason: "yearly_cap" }),
				ALL_ON,
				"UTC"
			)
		).toBe("Not counted, you reached 12 for this year");
	});

	it("gives no date for a paid friend while rewards are off", () => {
		const note = friendNote(
			friend({ status: "qualified", rewardDueAt: "2026-12-05T08:00:00.000Z" }),
			ALL_OFF,
			"UTC"
		);
		expect(note).toBe("Paid. Free months are not switched on yet.");
		expect(note).not.toContain("5 Dec");
	});

	it("never shows a reason it does not know", () => {
		expect(
			friendNote(
				friend({ status: "rejected", reason: "self_referral_device" }),
				ALL_ON,
				"UTC"
			)
		).toBe("Not counted");
	});

	it("copes with a missing or broken date", () => {
		expect(friendNote(friend({ status: "qualified" }), ALL_ON, "UTC")).toBe(
			"Paid, in the 14-day wait"
		);
		expect(
			friendNote(
				friend({ status: "rewarded", rewardedAt: "soon" }),
				ALL_ON,
				"UTC"
			)
		).toBe("Free month added");
	});

	it("gives days in the viewer's zone", () => {
		const added = friend({
			status: "rewarded",
			rewardedAt: "2026-12-31T23:59:59.000Z",
		});
		expect(friendNote(added, ALL_ON, "UTC")).toBe("Free month added 31 Dec");
		expect(friendNote(added, ALL_ON, "Asia/Singapore")).toBe(
			"Free month added 1 Jan"
		);
	});
});

describe("inviteShareLinks", () => {
	const link = "https://app.updatenight.com/r/abcdefgh";
	const text = "Join with my link & get 100% of Pro #free";
	const links = inviteShareLinks(link, text);
	const hrefOf = (network: string) =>
		links.find((item) => item.network === network)?.href ?? "";

	it("offers X, LinkedIn, WhatsApp, Telegram and email", () => {
		expect(links.map((item) => item.network)).toEqual([
			"x",
			"linkedin",
			"whatsapp",
			"telegram",
			"email",
		]);
	});

	it("carries the invite link and the text, percent encoded", () => {
		const x = new URL(hrefOf("x"));
		expect(x.origin + x.pathname).toBe("https://x.com/intent/tweet");
		expect(x.searchParams.get("url")).toBe(link);
		expect(x.searchParams.get("text")).toBe(text);

		const linkedin = new URL(hrefOf("linkedin"));
		expect(linkedin.hostname).toBe("www.linkedin.com");
		expect(linkedin.searchParams.get("url")).toBe(link);

		expect(new URL(hrefOf("whatsapp")).searchParams.get("text")).toBe(
			`${text} ${link}`
		);

		const telegram = new URL(hrefOf("telegram"));
		expect(telegram.searchParams.get("url")).toBe(link);
		expect(telegram.searchParams.get("text")).toBe(text);

		const email = hrefOf("email");
		expect(email.startsWith("mailto:?subject=")).toBe(true);
		expect(decodeURIComponent(email.split("&body=")[1] ?? "")).toBe(
			`${text}\n\n${link}`
		);
	});

	it("lets nothing in the text add a parameter or change the target", () => {
		const hostile = inviteShareLinks(
			"https://app.updatenight.com/r/abcdefgh",
			"x&url=https://evil.example#frag"
		);
		for (const item of hostile) {
			if (item.network === "email") {
				expect(item.href.split("&")).toHaveLength(2);
				continue;
			}
			const url = new URL(item.href);
			expect(url.hash).toBe("");
			expect(
				url.searchParams.getAll("url").includes("https://evil.example")
			).toBe(false);
		}
	});
});

describe("the invite banner", () => {
	const base = {
		closedAt: null,
		invited: true,
		now: NOW,
		offer: true,
		pathname: "/tools",
		signedIn: false,
	};

	it("shows to a signed-out visitor who came through a friend's link", () => {
		expect(inviteBannerVisible(base)).toBe(true);
		expect(inviteBannerVisible({ ...base, pathname: "/" })).toBe(true);
	});

	it("never shows without the cookie, after sign-up or while the discount is not set up", () => {
		expect(inviteBannerVisible({ ...base, invited: false })).toBe(false);
		expect(inviteBannerVisible({ ...base, signedIn: true })).toBe(false);
		expect(inviteBannerVisible({ ...base, offer: false })).toBe(false);
	});

	it("stays away on /pricing, embeds and the invite route", () => {
		for (const pathname of [
			"/pricing",
			"/pricing/teams",
			"/embed/tool/x",
			"/r/abcdefgh",
		]) {
			expect(inviteBannerVisible({ ...base, pathname })).toBe(false);
		}
		// Whole segments only.
		expect(inviteBannerVisible({ ...base, pathname: "/pricing-guide" })).toBe(
			true
		);
		expect(inviteBannerVisible({ ...base, pathname: "/roadmap" })).toBe(true);
	});

	it("stays closed for 60 days and comes back after", () => {
		expect(inviteBannerVisible({ ...base, closedAt: NOW - 1000 })).toBe(false);
		expect(inviteBannerVisible({ ...base, closedAt: NOW - 59 * DAY })).toBe(
			false
		);
		expect(inviteBannerVisible({ ...base, closedAt: NOW - 60 * DAY })).toBe(
			true
		);
	});

	it("ignores a closing time in the future", () => {
		expect(inviteBannerVisible({ ...base, closedAt: NOW + DAY })).toBe(true);
	});

	it("reads the stored closing time strictly", () => {
		expect(parseBannerClosedAt(String(NOW))).toBe(NOW);
		for (const bad of [
			null,
			undefined,
			"",
			"abc",
			"-5",
			"0",
			"1.5",
			"1e3x",
			"9".repeat(30),
		]) {
			expect(parseBannerClosedAt(bad)).toBeNull();
		}
	});
});

describe("the cached share ref", () => {
	const USER = "64f0c0ffee0ddba11c0ffee1";
	const OTHER = "64f0c0ffee0ddba11c0ffee2";
	const CODE = "abcdefgh";

	it("is read back for the user it was stored for", () => {
		expect(parseCachedShareRef(encodeCachedShareRef(USER, CODE), USER)).toBe(
			CODE
		);
	});

	it("is never given to another user of the same browser", () => {
		expect(
			parseCachedShareRef(encodeCachedShareRef(USER, CODE), OTHER)
		).toBeNull();
		expect(
			parseCachedShareRef(encodeCachedShareRef(USER, CODE), "")
		).toBeNull();
	});

	it("keeps only a real code", () => {
		for (const bad of [
			`${USER}:`,
			`${USER}:ABCDEFGH`,
			`${USER}:abcdefgh&x=1`,
			`${USER}:badge-harbor`,
			CODE,
			"",
			null,
			undefined,
		]) {
			expect(parseCachedShareRef(bad, USER)).toBeNull();
		}
	});
});

describe("moonCounts", () => {
	it("splits twelve moons into earned, waiting and open", () => {
		expect(moonCounts(0, 0)).toEqual({ lit: 0, half: 0, open: 12 });
		expect(moonCounts(3, 2)).toEqual({ lit: 3, half: 2, open: 7 });
	});

	it("never shows more than twelve", () => {
		expect(moonCounts(12, 4)).toEqual({ lit: 12, half: 0, open: 0 });
		expect(moonCounts(40, 0)).toEqual({ lit: 12, half: 0, open: 0 });
		expect(moonCounts(10, 9)).toEqual({ lit: 10, half: 2, open: 0 });
	});

	it("treats a broken number as none", () => {
		expect(moonCounts(Number.NaN, -3)).toEqual({ lit: 0, half: 0, open: 12 });
		expect(moonCounts(2.9, 1.2)).toEqual({ lit: 2, half: 1, open: 9 });
	});
});
