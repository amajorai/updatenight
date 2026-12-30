import { describe, expect, test } from "bun:test";
import { SAMPLE_EMAILS, SAMPLE_HTML } from "../all.ts";
import { SAMPLE_FOLLOW, SAMPLE_REPLY, SAMPLES } from "./fixtures.ts";
import { renderFollow } from "./follow.tsx";
import { renderFoundingThankYou } from "./founding-thank-you.tsx";
import { renderOrganizationInvitation } from "./organization-invitation.tsx";
import { quoteOf, REPLY_QUOTE_MAX, renderReply } from "./reply.tsx";
import { noticeParagraphs, renderTeamNotice } from "./team-notice.tsx";
import { renderWelcome } from "./welcome.tsx";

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
				"/brand-kit/icon/update-night-icon-black.png"
			);
			expect(email.html).toContain("Instrument Serif");
			expect(email.html).toContain("Reply to this email.");
			expect(email.html).toContain("The social network for builders.");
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

describe("a name that is empty or very long", () => {
	const siteUrl = "https://updatenight.com";
	const invite = (inviterName: string, organizationName: string) =>
		renderOrganizationInvitation({
			inviterName,
			organizationName,
			role: "member",
			siteUrl,
			url: `${siteUrl}/accept-invitation/123`,
		});

	test("leaves no gap in the invitation", async () => {
		const email = await invite(" ", "");
		expect(email.subject).toBe(
			"Someone invited you to a publisher on Update Night"
		);
		expect(email.text).toContain("Someone invited you to a publisher");
	});

	test("cuts a long name in the invitation", async () => {
		const email = await invite("Ada ".repeat(50), "Lantern\nWorks");
		const short = `${"Ada ".repeat(14)}A...`;
		expect(email.subject).toBe(
			`${short} invited you to Lantern Works on Update Night`
		);
	});

	test("leaves a name of spaces out of the greetings", async () => {
		expect((await renderWelcome({ name: "  ", siteUrl })).html).toContain(
			"You&#x27;re in."
		);
		expect(
			(await renderFoundingThankYou({ name: "  ", siteUrl })).html
		).toContain("Thank you, founder.");
	});
});

describe("the team notice", () => {
	test("keeps its paragraphs and lines", () => {
		expect(noticeParagraphs("One\nTwo\n\n \nThree\n")).toEqual([
			["One", "Two"],
			["Three"],
		]);
	});

	test("escapes what a sponsor wrote", async () => {
		const email = await renderTeamNotice({
			siteUrl: "https://updatenight.com",
			subject: "New sponsor",
			text: "Name: <script>attack</script>",
		});
		expect(email.html).not.toContain("<script>");
		expect(email.html).toContain("&lt;script&gt;attack&lt;/script&gt;");
	});
});

describe("the mails other packages send", () => {
	test("a link that holds only a picture has a name", async () => {
		for (const render of Object.values(SAMPLE_HTML)) {
			const html = await render();
			for (const [link] of html.matchAll(/<a [^>]*><img alt=""[^>]*><\/a>/g)) {
				expect(link).toContain("aria-label=");
			}
		}
	});

	for (const [name, render] of Object.entries(SAMPLE_HTML)) {
		test(name, async () => {
			const html = await render();
			expect(html).toStartWith("<!DOCTYPE html");
			expect(html).toContain("/brand-kit/icon/update-night-icon-black.png");
			expect(html).toContain(MAX_WIDTH);
			// Every one of them goes to a list, so every one can be stopped.
			expect(html).toMatch(WAY_OUT);
			expect(html).toContain("The social network for builders.");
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
		expect(follow.text).toContain("/people/grace");
		const reply = await renderReply(SAMPLE_REPLY);
		expect(reply.text).toContain(`/posts/${SAMPLE_REPLY.postId}`);
	});

	test("a follower without a public profile leads to the followers list", async () => {
		const follow = await renderFollow({
			...SAMPLE_FOLLOW,
			followerHandle: null,
		});
		expect(follow.html).toContain("/people/ada/followers");
		expect(follow.html).not.toContain("See their profile");
		expect(follow.html).toContain("See your followers");
	});

	test("says that the quote is the reply, not the reader's post", async () => {
		const titled = await renderReply({ ...SAMPLE_REPLY, postTitle: "Logs" });
		expect(titled.text).toContain('Their reply to your post "Logs"');
		const reply = await renderReply({ ...SAMPLE_REPLY, postTitle: undefined });
		expect(reply.text).toContain("Their reply to your post");
	});

	test("a reply without words, such as a picture, has no empty quote", async () => {
		const reply = await renderReply({ ...SAMPLE_REPLY, replyText: "  " });
		expect(reply.text).toContain("Grace Lin replied");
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

	test("a long address breaks instead of making the mail wider", async () => {
		const address = `https://example.com/${"long-".repeat(30)}`;
		const reply = await renderReply({ ...SAMPLE_REPLY, replyText: address });
		const before = reply.html.slice(0, reply.html.lastIndexOf(address));
		expect(before.slice(before.lastIndexOf("<p"))).toContain(
			"word-break:break-word"
		);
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
