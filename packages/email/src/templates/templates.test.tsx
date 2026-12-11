import { describe, expect, test } from "bun:test";
import { SAMPLE_EMAILS } from "../all.ts";
import { SAMPLES } from "./fixtures.ts";
import { renderOrganizationInvitation } from "./organization-invitation.tsx";

const NOT_YOU = /Not you\?|Didn't ask/;
const RUNS_OUT = /runs out in/;

const SAMPLE_URLS: Record<string, string | undefined> = {
	"magic-link": SAMPLES.magicLink.url,
	"verify-account": SAMPLES.verifyAccount.url,
	"password-link": SAMPLES.passwordLink.url,
	"organization-invitation": SAMPLES.organizationInvitation.url,
};

describe("every mail renders", () => {
	for (const [name, render] of Object.entries(SAMPLE_EMAILS)) {
		test(name, async () => {
			const email = await render();
			expect(email.subject.length).toBeGreaterThan(0);
			expect(email.html).toStartWith("<!DOCTYPE html");
			expect(email.html).toContain("Update Night");
			// The shared layout: the mark, the serif and the footer.
			expect(email.html).toContain(
				"/brand-kit/icon/update-night-icon-yellow.png"
			);
			expect(email.html).toContain("Instrument Serif");
			expect(email.html).toContain("Reply to this mail.");
			for (const body of [email.html, email.text]) {
				expect(body).not.toContain("undefined");
				expect(body).not.toContain("[object Object]");
				expect(body).not.toContain("NaN");
			}
			// A plain-text twin a person can read: words, no markup, no preview.
			expect(email.text.length).toBeGreaterThan(120);
			expect(email.text).not.toContain("<");
			expect(email.text.replace(/\s+/g, " ")).toContain("Reply to this mail.");
			expect(email.text).not.toContain("Button not working");
			const url = SAMPLE_URLS[name];
			if (url) {
				expect(email.html).toContain(url.replaceAll("&", "&amp;"));
				expect(email.text).toContain(url);
			}
		});
	}

	test("the sign-in, verify and password mails say what to do if it was not you", async () => {
		for (const name of ["magic-link", "verify-account", "password-link"]) {
			const email = await SAMPLE_EMAILS[name]?.();
			expect(email?.text, name).toMatch(NOT_YOU);
			expect(email?.text, name).toMatch(RUNS_OUT);
		}
	});
});

describe("the invitation mail", () => {
	test("escapes the names that come from other people", async () => {
		const email = await renderOrganizationInvitation({
			inviterName: '<img src=x onerror="alert(1)">',
			organizationName: "<script>attack</script>",
			role: "owner & editor",
			siteUrl: "https://updatenight.com",
			url: "https://updatenight.com/accept-invitation/123",
		});
		expect(email.html).not.toContain("<img src=x");
		expect(email.html).not.toContain("<script>");
		expect(email.html).toContain("&lt;script&gt;attack&lt;/script&gt;");
		expect(email.html).toContain("owner &amp; editor");
		expect(email.subject).toBe(
			'<img src=x onerror="alert(1)"> invited you to <script>attack</script> on Update Night'
		);
	});
});
