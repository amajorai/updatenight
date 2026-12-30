// The tag pages (#249): one page for each tag, the links to it from tools and
// news, other spellings of a tag, and tags that hold one thing or nothing.

import { mongo, WEB } from "./real-site.stack.mjs";

const LONG = "a-tag-with-forty-letters-and-no-room-lef";

function must(condition, words) {
	if (!condition) {
		throw new Error(words);
	}
}

export function prepare() {
	// Stored the way the site stores tags now; the old spelling is in the seed.
	mongo(`
		const now = new Date();
		const times = { createdAt: now, updatedAt: now };
		db.entries.insertMany(Array.from({ length: 27 }, (_, nr) => ({
			kind: "tool", slug: "lamp-" + nr, name: "Lamp " + nr,
			tagline: "Turns a light on when a build is done",
			description: "A made-up entry of the test site.",
			homepageUrl: "https://example.com/lamp/" + nr,
			categories: ["Developer Tools"], pricing: "free",
			tags: nr === 0 ? ["lamps", ${JSON.stringify(LONG)}, "only-one-lamp", "llm-agents", "developer-tools", "automation", "open-weights"] : ["lamps"],
			body: { overview: "It turns a light on.", keyFeatures: ["Bright"], gettingStarted: "Plug it in." },
			status: "published", source: { kind: "manual" }, viewCount: nr,
			publishedAt: new Date(now - nr * 60000), sharedAt: now, ...times,
		})));
		db.news.insertMany(Array.from({ length: 3 }, (_, nr) => ({
			title: "Made-up lamp story " + nr, summary: "A made-up story about lamps.",
			sourceUrl: "https://example.com/lamp-story-" + nr, sourceKey: "https://example.com/lamp-story-" + nr,
			sourceName: "Example News", postedAt: now, ingestedAt: now, status: "published",
			topics: nr === 0 ? ["lamps", "ai-policy"] : ["lamps"], category: "update", ...times,
		})));
	`);
}

export const scenes = [
	{
		name: "page",
		play: async ({ open, page, shot }) => {
			await open("/tags/lamps");
			await page.getByRole("heading", { name: "#lamps" }).waitFor();
			await page.getByText("27 tools and 3 news stories").first().waitFor();
			await shot("page-1");
			const pages = page.getByRole("navigation", { name: "Pages" });
			await pages.scrollIntoViewIfNeeded();
			await shot("page-1-end");
			await pages.getByRole("link", { name: "Older" }).click();
			await page.getByText("Page 2 of 2").waitFor();
			await shot("page-2");
			must(
				(await page.getByRole("heading", { name: /^Lamp \d+$/ }).count()) === 3,
				"page 2 does not hold the last three tools"
			);
			await page.goBack();
			await page.getByText("Page 1 of 2").waitFor();
		},
	},
	{
		name: "from-a-tool",
		play: async ({ open, page, shot }) => {
			await open("/tools/lamp-0");
			const link = page.locator('main a[href="/tags/only-one-lamp"]').first();
			await link.scrollIntoViewIfNeeded();
			await shot("tool-tags");
			await link.click();
			await page.waitForURL("**/tags/only-one-lamp");
			await page.getByText("1 tool with this tag").first().waitFor();
			await shot("one-tool");
			await page.goBack();
			await page.waitForURL("**/tools/lamp-0");
			await page.locator(`main a[href="/tags/${LONG}"]`).first().click();
			await page.getByRole("heading", { name: LONG }).waitFor();
			await shot("long-tag");
		},
	},
	{
		name: "from-a-story",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.news}`);
			const link = page.locator('main a[href^="/tags/"]').first();
			await link.scrollIntoViewIfNeeded();
			await shot("story-tags");
			await link.click();
			await page.waitForURL("**/tags/ai-agents");
			await page.getByRole("heading", { name: "#ai-agents" }).waitFor();
			await shot("ai-agents");
		},
	},
	{
		name: "spellings",
		play: async ({ open, page }) => {
			for (const [address, end] of [
				["agents", "ai-agents"],
				["AI%20Agents", "ai-agents"],
				["Lamps", "lamps"],
				["policy", "ai-policy"],
			]) {
				await open(`/tags/${address}`);
				must(
					page.url() === `${WEB}/tags/${end}`,
					`/tags/${address} ends at ${page.url()}`
				);
				await page.getByRole("heading", { name: `#${end}` }).waitFor();
			}
		},
	},
	{
		expected: ["404"],
		name: "unknown",
		play: async ({ open, page, shot }) => {
			for (const address of ["no-such-tag", "%E0%A4%A", "lamps?page=9"]) {
				await open(`/tags/${address}`);
				must(
					(await page.getByRole("heading", { name: /^#/ }).count()) === 0,
					`/tags/${address} shows a tag page`
				);
			}
			await shot("unknown");
		},
	},
];
