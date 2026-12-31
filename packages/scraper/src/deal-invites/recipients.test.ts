import { describe, expect, it } from "bun:test";
import {
	emailDomain,
	isFreeMailDomain,
	isSecurityTxtSource,
	listedMerchantKeys,
	merchantKey,
	type SelectionInput,
	selectRecipients,
	skipReason,
} from "./recipients.ts";
import type { InviteContact } from "./store.ts";
import {
	CAMPAIGN_ID,
	campaign12,
	consentedContact,
	contact,
} from "./test-fixtures.ts";

function input(
	contacts: InviteContact[],
	extra: Partial<SelectionInput> = {}
): SelectionInput {
	// The address rules are tested with the cold path on; the off switch
	// has its own tests below.
	return {
		campaign: campaign12(),
		coldPathEnabled: true,
		contacts,
		kind: "invite",
		invitedIds: new Set(),
		remindedIds: new Set(),
		listedMerchants: new Set(),
		...extra,
	};
}

function reasonOf(
	c: InviteContact,
	extra: Partial<SelectionInput> = {}
): string | null {
	return skipReason(c, input([c], extra));
}

describe("address rules", () => {
	it("reads the domain of a valid address only", () => {
		expect(emailDomain(" Sales@Acme.IO ")).toBe("acme.io");
		expect(emailDomain("no-at-sign.example.com")).toBeNull();
		expect(emailDomain("two@@acme.io")).toBeNull();
		expect(emailDomain("a@localhost")).toBeNull();
		expect(emailDomain("Name <a@acme.io>")).toBeNull();
	});

	it("knows free mail domains and their subdomains, not look-alikes", () => {
		expect(isFreeMailDomain("gmail.com")).toBe(true);
		expect(isFreeMailDomain("GMAIL.COM")).toBe(true);
		expect(isFreeMailDomain("eu.outlook.com")).toBe(true);
		expect(isFreeMailDomain("notgmail.com")).toBe(false);
		expect(isFreeMailDomain("acme.io")).toBe(false);
	});

	it("spots security.txt sources at the root or under .well-known", () => {
		expect(
			isSecurityTxtSource("https://acme.io/.well-known/security.txt")
		).toBe(true);
		expect(isSecurityTxtSource("https://acme.io/security.txt?x=1")).toBe(true);
		expect(isSecurityTxtSource("/.well-known/security.txt")).toBe(true);
		expect(isSecurityTxtSource("https://acme.io/contact")).toBe(false);
		expect(isSecurityTxtSource("https://acme.io/security.txt-guide")).toBe(
			false
		);
	});
});

describe("skipReason", () => {
	it("passes a business address with a source", () => {
		expect(reasonOf(contact("acme.io"))).toBeNull();
	});

	it("never mails an opted out, bounced or complained contact", () => {
		expect(reasonOf(contact("a.io", { optedOut: true }))).toBe("opted out");
		expect(reasonOf(contact("b.io", { bounced: true }))).toBe("bounced");
		expect(reasonOf(contact("c.io", { complained: true }))).toBe("complained");
	});

	it("needs an email source and refuses security.txt ones", () => {
		expect(reasonOf(contact("a.io", { emailSource: undefined }))).toBe(
			"no email source"
		);
		expect(reasonOf(contact("a.io", { emailSource: "  " }))).toBe(
			"no email source"
		);
		expect(
			reasonOf(
				contact("a.io", {
					emailSource: "https://a.io/.well-known/security.txt",
				})
			)
		).toBe("security.txt source");
	});

	it("refuses free mail and invalid addresses", () => {
		expect(reasonOf(contact("a.io", { email: "founder@gmail.com" }))).toBe(
			"free mail domain"
		);
		expect(reasonOf(contact("a.io", { email: "not an address" }))).toBe(
			"invalid address"
		);
	});

	it("matches the contact kind to the campaign, software by default", () => {
		expect(reasonOf(contact("a.io", { kind: "shop" }))).toBe(
			"kind not in campaign"
		);
		const shops = campaign12({ kinds: ["shop"] });
		expect(reasonOf(contact("a.io"), { campaign: shops })).toBe(
			"kind not in campaign"
		);
		expect(
			reasonOf(contact("a.io", { kind: "shop" }), { campaign: shops })
		).toBe(null);
	});

	it("skips a merchant that listed a deal, matching on the host", () => {
		const c = contact("acme.io", {
			merchantUrl: "https://www.Acme.io/pricing",
		});
		expect(reasonOf(c, { listedMerchants: new Set(["acme.io"]) })).toBe(
			"has a deal"
		);
	});

	it("invites once per campaign, from the log or the contact", () => {
		const c = contact("a.io");
		expect(reasonOf(c, { invitedIds: new Set([c._id]) })).toBe(
			"already invited"
		);
		const marked = contact("b.io", { invitedCampaignIds: [CAMPAIGN_ID] });
		expect(reasonOf(marked)).toBe("already invited");
		const otherCampaign = contact("c.io", { invitedCampaignIds: ["other"] });
		expect(reasonOf(otherCampaign)).toBeNull();
	});

	it("reminds only invited contacts, once", () => {
		const c = contact("a.io");
		expect(reasonOf(c, { kind: "reminder" })).toBe("not invited yet");
		expect(
			reasonOf(c, { kind: "reminder", invitedIds: new Set([c._id]) })
		).toBeNull();
		expect(
			reasonOf(c, {
				kind: "reminder",
				invitedIds: new Set([c._id]),
				remindedIds: new Set([c._id]),
			})
		).toBe("already reminded");
	});
});

describe("cold path off switch", () => {
	it("skips a scraped contact without consent while the cold path is off", () => {
		const scraped = contact("a.io");
		expect(reasonOf(scraped, { coldPathEnabled: false })).toBe(
			"no consent, cold path off"
		);
		expect(reasonOf(scraped, { coldPathEnabled: true })).toBeNull();
	});

	it("needs both the consent time and source", () => {
		const noTime = contact("a.io", { consentSource: "invite_checkbox" });
		const noSource = contact("b.io", {
			consentAt: new Date("2026-11-01T00:00:00.000Z"),
		});
		expect(reasonOf(noTime, { coldPathEnabled: false })).toBe(
			"no consent, cold path off"
		);
		expect(reasonOf(noSource, { coldPathEnabled: false })).toBe(
			"no consent, cold path off"
		);
	});

	it("keeps an opted-in contact, and every other rule still comes first", () => {
		expect(
			reasonOf(consentedContact("a.io"), { coldPathEnabled: false })
		).toBeNull();
		expect(
			reasonOf(consentedContact("b.io", { optedOut: true }), {
				coldPathEnabled: false,
			})
		).toBe("opted out");
		expect(
			reasonOf(contact("c.io", { email: "x@gmail.com" }), {
				coldPathEnabled: false,
			})
		).toBe("free mail domain");
	});
});

describe("listedMerchantKeys", () => {
	it("counts published and owner deals, not scraped or member drafts or rejected ones", () => {
		const keys = listedMerchantKeys([
			{
				merchantUrl: "https://pub.io",
				status: "published",
				source: "scraped",
				rejected: false,
			},
			{
				merchantUrl: "https://owner.io",
				status: "draft",
				source: "owner",
				rejected: false,
			},
			{
				merchantUrl: "https://scraped.io",
				status: "draft",
				source: "scraped",
				rejected: false,
			},
			{
				merchantUrl: "https://member.io",
				status: "draft",
				source: "member",
				rejected: false,
			},
			{
				merchantUrl: "https://rejected.io",
				status: "draft",
				source: "owner",
				rejected: true,
			},
		]);
		expect([...keys].sort()).toEqual(["owner.io", "pub.io"]);
	});

	it("keys merchants by host without www", () => {
		expect(merchantKey("https://WWW.Acme.io/x?y=1")).toBe("acme.io");
	});
});

describe("selectRecipients", () => {
	it("orders never invited first, then oldest invite, and counts skips", () => {
		const old = contact("old.io", {
			lastInvitedAt: new Date("2025-12-01T00:00:00.000Z"),
		});
		const recent = contact("recent.io", {
			lastInvitedAt: new Date("2026-06-01T00:00:00.000Z"),
		});
		const fresh = contact("zz-fresh.io");
		const gmail = contact("g.io", { email: "x@gmail.com" });
		const out = contact("o.io", { optedOut: true });
		const selection = selectRecipients(input([recent, gmail, old, out, fresh]));
		expect(selection.eligible.map((c) => c.merchantUrl)).toEqual([
			"https://zz-fresh.io/",
			"https://old.io/",
			"https://recent.io/",
		]);
		expect(selection.skipped).toEqual({
			"free mail domain": 1,
			"opted out": 1,
		});
	});

	it("keeps one contact per address, ignoring case", () => {
		const a = contact("a.io", { email: "deals@shared.io" });
		const b = contact("b.io", { email: "DEALS@shared.io" });
		const selection = selectRecipients(input([b, a]));
		expect(selection.eligible.map((c) => c._id)).toEqual([a._id]);
		expect(selection.skipped).toEqual({ "duplicate address": 1 });
	});

	it("skips an address that another shop unsubscribed, bounced or reported", () => {
		for (const [history, reason] of [
			[{ optedOut: true }, "opted out"],
			[{ bounced: true }, "bounced"],
			[{ complained: true }, "complained"],
		] as const) {
			const a = contact("a.io", { email: "deals@shared.io", ...history });
			const b = contact("b.io", { email: " Deals@Shared.io " });
			const selection = selectRecipients(input([b, a]));
			expect(selection.eligible).toEqual([]);
			expect(selection.skipped).toEqual({ [reason]: 2 });
		}
	});

	it("mails an address once per campaign, whichever shop it was for", () => {
		const a = contact("a.io", { email: "deals@shared.io" });
		const b = contact("b.io", { email: "deals@shared.io" });
		const both = new Set([a._id, b._id]);
		expect(
			selectRecipients(input([a, b], { invitedIds: new Set([a._id]) })).skipped
		).toEqual({ "already invited": 2 });
		const reminder = { invitedIds: both, kind: "reminder" } as const;
		expect(
			selectRecipients(input([a, b], reminder)).eligible.map((c) => c._id)
		).toEqual([a._id]);
		expect(
			selectRecipients(
				input([a, b], { ...reminder, remindedIds: new Set([a._id]) })
			).skipped
		).toEqual({ "already reminded": 2 });
	});
});
