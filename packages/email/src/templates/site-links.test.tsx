import { describe, expect, test } from "bun:test";
import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import { type DigestItem, renderDigest } from "./digest.tsx";
import { SAMPLE_DIGEST_ITEMS } from "./fixtures.ts";
import { renderFoundingThankYou } from "./founding-thank-you.tsx";
import { renderWelcome } from "./welcome.tsx";

// The href of each <a> of a mail. The font stylesheet <link> of the head is
// not a link the reader follows, so it is left out.
const ANCHOR_HREF = /<a\b[^>]*\bhref="([^"]*)"/g;
const SITES = [DEFAULT_SITE_URL, "https://updatenight.com"];

function linksOf(html: string): string[] {
	return [...html.matchAll(ANCHOR_HREF)].map((match) =>
		(match[1] ?? "").replaceAll("&amp;", "&")
	);
}

async function renderAll(siteUrl: string): Promise<Record<string, string>> {
	return {
		welcome: (await renderWelcome({ name: "Ada", siteUrl })).html,
		founding: (await renderFoundingThankYou({ name: "Ada", siteUrl })).html,
		digest: (
			await renderDigest({ items: SAMPLE_DIGEST_ITEMS, name: "Ada", siteUrl })
		).html,
	};
}

describe("the site links of the mail templates", () => {
	for (const site of SITES) {
		test(`every link starts with ${site}`, async () => {
			const mails = await renderAll(site);
			for (const [name, html] of Object.entries(mails)) {
				const links = linksOf(html);
				expect(links.length, name).toBeGreaterThan(0);
				for (const link of links) {
					expect(link.startsWith(`${site}/`), `${name}: ${link}`).toBe(true);
				}
			}
		});
	}

	test("the welcome mail links its three first moves and the home page", async () => {
		const mails = await renderAll("https://updatenight.com");
		expect(new Set(linksOf(mails.welcome ?? ""))).toEqual(
			new Set([
				"https://updatenight.com/?ref=updatenight",
				"https://updatenight.com/stacks?ref=updatenight",
				"https://updatenight.com/news?ref=updatenight",
			])
		);
	});

	test("the founding mail opens the account page", async () => {
		const mails = await renderAll("https://updatenight.com");
		expect(new Set(linksOf(mails.founding ?? ""))).toEqual(
			new Set([
				"https://updatenight.com/?ref=updatenight",
				"https://updatenight.com/account?ref=updatenight",
			])
		);
	});

	test("each digest item links to its own page", async () => {
		const mails = await renderAll(DEFAULT_SITE_URL);
		const links = linksOf(mails.digest ?? "");
		for (const page of [
			"/tools/bun",
			"/mcp/github-server",
			"/libraries/shadcn-ui/button",
		]) {
			expect(links).toContain(`${DEFAULT_SITE_URL}${page}?ref=updatenight`);
		}
	});

	test("a digest item without a page is named without a link", async () => {
		const item = {
			...SAMPLE_DIGEST_ITEMS[2],
			componentLibrarySlug: undefined,
		} as DigestItem;
		const { html } = await renderDigest({
			items: [item],
			siteUrl: DEFAULT_SITE_URL,
		});
		expect(linksOf(html).some((link) => link.includes("button"))).toBe(false);
		expect(html).toContain("Button");
	});
});
