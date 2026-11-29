import { describe, expect, it } from "bun:test";
import { SENDER_LINE } from "./config.ts";
import {
	countriesPhrase,
	formatCampaignDate,
	renderDealEmail,
	renderSubject,
	subjectCountry,
	TEMPLATE_VERSION,
	whyLine,
} from "./template.ts";
import {
	campaign12,
	consentedContact,
	contact,
	fakeLinks,
} from "./test-fixtures.ts";

const LINE_BREAK_RE = /[\r\n]/;

describe("country words", () => {
	it("names one, two or many countries", () => {
		expect(subjectCountry(["SG"])).toBe("Singapore");
		expect(subjectCountry(["SG", "MY"])).toBe("Singapore and Malaysia");
		expect(subjectCountry(["SG", "MY", "ID", "TH"])).toBe(
			"Singapore and 3 more"
		);
		expect(countriesPhrase(["SG", "MY", "ID"])).toBe(
			"Singapore, Malaysia and Indonesia"
		);
	});

	it("treats WW or no countries as worldwide", () => {
		expect(subjectCountry(["WW"])).toBe("Worldwide");
		expect(subjectCountry([])).toBe("Worldwide");
		expect(countriesPhrase(["SG", "WW"])).toBe("shoppers worldwide");
	});

	it("dates campaigns in Singapore time", () => {
		// 16:00 UTC on 11 Dec is 00:00 on 12 Dec in Singapore.
		expect(formatCampaignDate(new Date("2026-12-11T16:00:00.000Z"))).toBe(
			"12 Dec 2026"
		);
	});
});

describe("renderSubject", () => {
	it("follows the plan and starts with <ADV>", () => {
		expect(renderSubject("invite", campaign12({ countries: ["SG"] }))).toBe(
			"<ADV> List your 12.12 deal on Update Night (Singapore)"
		);
		expect(renderSubject("reminder", campaign12())).toBe(
			"<ADV> Reminder: list your 12.12 deal on Update Night (Singapore and Malaysia)"
		);
	});

	it("keeps a campaign name with line breaks on one header line", () => {
		const subject = renderSubject(
			"invite",
			campaign12({ name: "12.12\r\nBcc: x@y.z" })
		);
		expect(subject).toBe(
			"<ADV> List your 12.12 Bcc: x@y.z deal on Update Night (Singapore and Malaysia)"
		);
		expect(subject).not.toMatch(LINE_BREAK_RE);
	});
});

describe("renderDealEmail", () => {
	it("renders the plan's invite text with the injected links", async () => {
		const c = contact("acme.io", { merchantName: "Acme" });
		const email = await renderDealEmail("invite", c, campaign12(), fakeLinks);
		expect(email.templateVersion).toBe(TEMPLATE_VERSION);
		expect(email.text).toBe(
			[
				"Hi Acme team,",
				"",
				`Update Night is running a 12.12 deals page for Singapore and Malaysia, from 12 Dec 2026 to 12 Dec 2026. Listing a deal is free. Add your discount here, it takes two minutes: https://form.test/12-12-2026/${c._id}`,
				"",
				"Featured spots at the top of the page are also available from $29.",
				"",
				"You get this because this address is listed publicly as the business contact of acme.io.",
				"",
				"Update Night, A Major Pte. Ltd., Singapore",
				`Don't want these? Unsubscribe: https://unsub.test/${c._id}`,
				"",
			].join("\n")
		);
	});

	it("puts the sender line and both links in the HTML, escaped", async () => {
		const c = contact("acme.io", { merchantName: "<b>Acme & Co</b>" });
		const links = () => ({
			formUrl: "https://form.test/?a=1&b=2",
			unsubscribeUrl: 'https://unsub.test/?t="x"',
		});
		const email = await renderDealEmail("invite", c, campaign12(), links);
		expect(email.html).toContain("Hi &lt;b&gt;Acme &amp; Co&lt;/b&gt; team,");
		expect(email.html).not.toContain("<b>Acme");
		expect(email.html).toContain('href="https://form.test/?a=1&amp;b=2"');
		expect(email.html).toContain('href="https://unsub.test/?t=&quot;x&quot;"');
		expect(email.html).toContain(SENDER_LINE);
	});

	it("greets by host without a name and prices shop contacts in SGD", async () => {
		const c = contact("shop.sg", {
			kind: "shop",
			merchantUrl: "https://www.shop.sg/",
		});
		const email = await renderDealEmail(
			"reminder",
			c,
			campaign12({ kinds: ["shop"] }),
			fakeLinks
		);
		expect(email.text.startsWith("Hi shop.sg team,\n")).toBe(true);
		expect(email.text).toContain("A reminder: Update Night's 12.12 deals page");
		expect(email.text).toContain("available from S$39.");
		expect(email.text).toContain(SENDER_LINE);
	});

	it("carries one-click unsubscribe headers on the same unsubscribe link", async () => {
		const c = contact("acme.io");
		const email = await renderDealEmail("reminder", c, campaign12(), fakeLinks);
		expect(email.headers).toEqual({
			"List-Unsubscribe": `<https://unsub.test/${c._id}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		});
		expect(email.subject.startsWith("<ADV> ")).toBe(true);
	});

	it("says why an opted-in owner gets the email, in text and HTML", async () => {
		const c = consentedContact("acme.io", { consentSource: "slot_purchased" });
		const email = await renderDealEmail("invite", c, campaign12(), fakeLinks);
		const why =
			"You get this because you bought a featured spot on Update Night.";
		expect(email.text).toContain(`\n${why}\n`);
		expect(email.html).toContain(`<p>${why}</p>`);
		expect(email.text).not.toContain("listed publicly");
	});

	it("awaits an async links function", async () => {
		const c = contact("a.io");
		const email = await renderDealEmail("invite", c, campaign12(), () =>
			Promise.resolve({
				formUrl: "https://f.test",
				unsubscribeUrl: "https://u.test",
			})
		);
		expect(email.text).toContain("two minutes: https://f.test\n");
		expect(email.text).toContain("Unsubscribe: https://u.test\n");
	});
});

describe("whyLine", () => {
	it("names the opt-in for every consent source", () => {
		expect(whyLine(consentedContact("a.io"))).toBe(
			"You get this because you submitted a deal on Update Night."
		);
		expect(
			whyLine(consentedContact("a.io", { consentSource: "listing_claimed" }))
		).toBe("You get this because you claimed your listing on Update Night.");
		expect(
			whyLine(consentedContact("a.io", { consentSource: "invite_checkbox" }))
		).toBe(
			"You get this because you asked Update Night to invite you to future sales."
		);
	});

	it("falls back to the public business address without a full consent", () => {
		const half = contact("www.acme.io", { consentSource: "deal_submitted" });
		expect(whyLine(half)).toBe(
			"You get this because this address is listed publicly as the business contact of acme.io."
		);
		expect(whyLine(contact("a.io", { merchantUrl: "not a url" }))).toBe(
			"You get this because this address is listed publicly as a business contact."
		);
	});
});
