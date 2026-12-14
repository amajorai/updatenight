import { describe, expect, test } from "bun:test";
import { SAMPLE_EMAILS, SAMPLE_HTML } from "../all.ts";
import { SAMPLE_FOLLOW, SAMPLE_REPLY, SAMPLES } from "./fixtures.ts";
import { renderFollow } from "./follow.tsx";
import { renderOrganizationInvitation } from "./organization-invitation.tsx";
import { quoteOf, REPLY_QUOTE_MAX, renderReply } from "./reply.tsx";

const NOT_YOU = /Not you\?|Didn't ask/;
const RUNS_OUT = /runs out in/;
const EM_DASH = "\u2014";
const MAX_WIDTH = "max-width:600px";
const WAY_OUT = /[Uu]nsubscribe|Never send to this address/;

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
			expect(email.html).toContain("Reply to this email.");
			expect(email.html).toContain(MAX_WIDTH);
			for (const body of [email.html, email.text]) {
				expect(body).not.toContain("undefined");
				expect(body).not.toContain("[object Object]");
				expect(body).not.toContain("NaN");
				expect(body).not.toContain(EM_DASH);
			}
			// A plain-text twin a person can read: words, no markup, no preview.
			expect(email.text.length).toBeGreaterThan(120);
			expect(email.text).not.toContain("<");
			expect(email.text.replace(/\s+/g, " ")).toContain("Reply to this email.");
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

describe("the mails other packages send", () => {
	for (const [name, render] of Object.entries(SAMPLE_HTML)) {
		test(name, async () => {
			const html = await render();
			expect(html).toStartWith("<!DOCTYPE html");
			expect(html).toContain("/brand-kit/icon/update-night-icon-yellow.png");
			expect(html).toContain(MAX_WIDTH);
			// Every one of them goes to a list, so every one can be stopped.
			expect(html).toMatch(WAY_OUT);
			expect(html).not.toContain(EM_DASH);
			expect(html).not.toContain("undefined");
			expect(html).not.toContain("NaN");
			expect(html).not.toContain('rel="preload"');
		});
	}
});

describe("the follow and reply mails", () => {
	test("escape what other people wrote", async () => {
		const follow = await renderFollow({
			...SAMPLE_FOLLOW,
			followerName: "<script>x</script>",
		});
		expect(follow.html).not.toContain("<script>x");
		expect(follow.html).toContain("&lt;script&gt;x&lt;/script&gt;");
		const reply = await renderReply({
			...SAMPLE_REPLY,
			replyText: '<img src=x onerror="alert(1)"> & more',
		});
		expect(reply.html).not.toContain("<img src=x");
		expect(reply.html).toContain("&amp; more");
	});

	test("link to the profile and the thread", async () => {
		const follow = await renderFollow(SAMPLE_FOLLOW);
		expect(follow.text).toContain(
			`/people/${encodeURIComponent(SAMPLE_FOLLOW.followerHandle)}`
		);
		const reply = await renderReply(SAMPLE_REPLY);
		expect(reply.text).toContain(`/posts/${SAMPLE_REPLY.postId}`);
	});

	test("only offer to turn them off when there is a page for it", async () => {
		const without = await renderFollow(SAMPLE_FOLLOW);
		expect(without.html).not.toContain("Turn these off");
		const withLink = await renderFollow({
			...SAMPLE_FOLLOW,
			manageUrl: "https://updatenight.com/account",
		});
		expect(withLink.html).toContain("Turn these off");
	});

	test("a long reply is cut at a word", () => {
		const long = "word ".repeat(200);
		const quote = quoteOf(long);
		expect(quote.length).toBeLessThanOrEqual(REPLY_QUOTE_MAX + 1);
		expect(quote).toEndWith("\u2026");
		expect(quote).not.toContain("wor\u2026");
		expect(quoteOf("  short \n  reply ")).toBe("short reply");
	});
});
