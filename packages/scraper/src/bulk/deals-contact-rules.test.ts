import { describe, expect, it } from "bun:test";
import {
	type ContactMerchant,
	decodeCloudflareEmail,
	discoverContactLinks,
	emailRejection,
	extractEmails,
	pickBusinessEmail,
	xorByte,
} from "./deals-contact-rules.ts";

const ACME: ContactMerchant = { host: "www.acme.dev", name: "Acme Cloud" };

/** Cloudflare's protected form of an address: key byte, then XOR bytes. */
function cloudflareHex(email: string, key = 0x2a): string {
	const bytes = [
		key,
		...[...email].map((char) => xorByte(char.charCodeAt(0), key)),
	];
	return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const CONTACT_PAGE = `<html><body>
<h1>Contact us</h1>
<p>Partnerships: <a href="mailto:partners@acme.dev?subject=Hi">partners@acme.dev</a></p>
<p>Founder: <a href="mailto:jane.doe@acme.dev">Jane</a></p>
<p>Security reports: security@acme.dev</p>
<img src="/logo@2x.png" alt="">
<footer>Write to <a href="/cdn-cgi/l/email-protection#${cloudflareHex("hello@acme.dev")}">[email protected]</a></footer>
</body></html>`;

describe("contact page discovery", () => {
	it("finds contact and about pages on the merchant's own site", () => {
		const home = `<a href="/about">About</a>
<a href="/contact-us/">Contact</a>
<a href="/docs/contact-api">Contact API</a>
<a href="https://other.com/contact">Contact</a>`;
		expect(discoverContactLinks(home, "https://acme.dev/")).toEqual([
			"https://acme.dev/about",
			"https://acme.dev/contact-us/",
		]);
	});
});

describe("email extraction", () => {
	it("reads mailto links, page text and protected addresses", () => {
		const emails = extractEmails(CONTACT_PAGE);
		expect(emails).toContain("partners@acme.dev");
		expect(emails).toContain("jane.doe@acme.dev");
		expect(emails).toContain("hello@acme.dev");
		expect(emails).toContain("security@acme.dev");
	});

	it("decodes a Cloudflare protected address", () => {
		expect(decodeCloudflareEmail(cloudflareHex("sales@acme.dev"))).toBe(
			"sales@acme.dev"
		);
		expect(decodeCloudflareEmail("zz")).toBeUndefined();
	});
});

describe("contact filters", () => {
	it("allows role addresses on the merchant's own domain", () => {
		expect(emailRejection("hello@acme.dev", ACME)).toBeUndefined();
		expect(emailRejection("sales-apac@acme.dev", ACME)).toBeUndefined();
		expect(emailRejection("partners@mail.acme.dev", ACME)).toBeUndefined();
	});

	it("refuses security, privacy, legal and no-reply addresses", () => {
		for (const email of [
			"security@acme.dev",
			"privacy@acme.dev",
			"legal@acme.dev",
			"noreply@acme.dev",
			"abuse@acme.dev",
		]) {
			expect(emailRejection(email, ACME)).toBe("blocked-role");
		}
	});

	it("refuses addresses that look personal", () => {
		expect(emailRejection("jane.doe@acme.dev", ACME)).toBe("personal");
		expect(emailRejection("jane.doe@gmail.com", ACME)).toBe("free-mail");
		expect(emailRejection("acmecloud.team@gmail.com", ACME)).toBeUndefined();
	});

	it("refuses other domains, placeholders and file names", () => {
		expect(emailRejection("hello@partner.io", ACME)).toBe("other-domain");
		expect(emailRejection("you@example.com", ACME)).toBe("placeholder");
		expect(emailRejection("logo@2x.png", ACME)).toBe("invalid");
		expect(
			emailRejection("0123456789abcdef0123@o1.ingest.sentry.io", ACME)
		).toBe("invalid");
	});

	it("picks partners before hello, and nothing from security.txt", () => {
		const page = "https://acme.dev/contact";
		const found = extractEmails(CONTACT_PAGE).map((email) => ({
			email,
			source: page,
		}));
		expect(pickBusinessEmail(found, ACME)).toEqual({
			email: "partners@acme.dev",
			source: page,
		});
		expect(
			pickBusinessEmail(
				[
					{
						email: "hello@acme.dev",
						source: "https://acme.dev/.well-known/security.txt",
					},
				],
				ACME
			)
		).toBeUndefined();
	});
});
