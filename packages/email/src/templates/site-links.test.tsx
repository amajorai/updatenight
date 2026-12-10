import { describe, expect, test } from "bun:test";
import { render } from "@react-email/components";
import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import { DigestEmail, type DigestItem } from "./digest.tsx";
import { FoundingThankYouEmail } from "./founding-thank-you.tsx";
import { WelcomeEmail } from "./welcome.tsx";

const HREF = /href="([^"]*)"/g;
const SITES = [DEFAULT_SITE_URL, "https://updatenight.com"];

const ITEMS: DigestItem[] = [
	{
		kind: "tool",
		slug: "bun",
		name: "Bun",
		tagline: "A fast JavaScript runtime.",
		homepageUrl: "https://bun.sh",
	},
	{
		kind: "mcp",
		slug: "github-server",
		name: "GitHub MCP",
		tagline: "Issues and pull requests.",
		homepageUrl: "https://github.com",
	},
	{
		kind: "component",
		slug: "button",
		componentLibrarySlug: "shadcn-ui",
		componentSlug: "button",
		name: "Button",
		tagline: "A button.",
		homepageUrl: "https://ui.shadcn.com",
	},
];

function linksOf(html: string): string[] {
	return [...html.matchAll(HREF)].map((match) =>
		(match[1] ?? "").replaceAll("&amp;", "&")
	);
}

async function renderAll(siteUrl: string): Promise<Record<string, string>> {
	return {
		welcome: await render(<WelcomeEmail name="Ada" siteUrl={siteUrl} />),
		founding: await render(
			<FoundingThankYouEmail name="Ada" siteUrl={siteUrl} />
		),
		digest: await render(
			<DigestEmail
				items={ITEMS}
				siteUrl={siteUrl}
				user={{ name: "Ada", email: "ada@example.com" }}
			/>
		),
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

	test("the welcome and founding mails open the home page", async () => {
		const mails = await renderAll("https://updatenight.com");
		expect(linksOf(mails.welcome ?? "")).toEqual([
			"https://updatenight.com/?ref=updatenight",
		]);
		expect(linksOf(mails.founding ?? "")).toEqual([
			"https://updatenight.com/?ref=updatenight",
		]);
	});

	test("each digest item links to its own page", async () => {
		const mails = await renderAll(DEFAULT_SITE_URL);
		expect(linksOf(mails.digest ?? "")).toEqual([
			`${DEFAULT_SITE_URL}/tools/bun?ref=updatenight`,
			`${DEFAULT_SITE_URL}/mcp/github-server?ref=updatenight`,
			`${DEFAULT_SITE_URL}/libraries/shadcn-ui/button?ref=updatenight`,
		]);
	});

	test("a digest item without a page is named without a link", async () => {
		const html = await render(
			<DigestEmail
				items={[{ ...ITEMS[2], componentLibrarySlug: undefined } as DigestItem]}
				siteUrl={DEFAULT_SITE_URL}
				user={{ email: "ada@example.com" }}
			/>
		);
		expect(linksOf(html)).toEqual([]);
		expect(html).toContain("Button");
	});
});
