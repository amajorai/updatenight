// The pages people land on from a search (#724): the best of a category, the
// alternatives of a tool, two tools side by side, and the short facts of an
// entry. What they say has to be in the listings, one address shows a pair,
// and a page without enough to compare asks to stay out of the index.

import assert from "node:assert/strict";
import { mongo, WEB } from "./real-site.stack.mjs";

const CLOSE_TAGS = ["cron-jobs", "job-scheduler", "task-queue"];
/** Six tools that do the same work; the last one has no repository. */
const TOOLS = [
	{ days: 2, name: "Tidebell", pricing: "open-source", stars: 48_210 },
	{ days: 9, name: "Foghorn", pricing: "freemium", stars: 21_400 },
	{ days: 30, name: "Marlinspike", pricing: "open-source", stars: 9870 },
	{ days: 45, name: "Nightwatch", pricing: "paid", stars: 4300 },
	{ days: 700, name: "Old Anchor", pricing: "free", stars: 15_800 },
	{ name: "Dogwatch", pricing: "paid" },
].map((tool) => ({
	...tool,
	slug: tool.name.toLowerCase().replaceAll(" ", "-"),
	tagline: `${tool.name} is a job scheduler with a task queue for small teams`,
	tags: CLOSE_TAGS,
}));
/** On the same shelf, but it does something else. */
const LONER = {
	days: 5,
	name: "Glass Float",
	pricing: "free",
	slug: "glass-float",
	stars: 2100,
	tagline: "Turns meeting notes into calendar entries",
	tags: ["meeting-notes"],
};
const SHELF = "/tools/category/automation";
const PAIR = "/tools/compare/foghorn-vs-tidebell";

export function prepare() {
	mongo(`
		const now = new Date();
		const before = (days) => new Date(now - days * 86400000);
		for (const [nr, tool] of ${JSON.stringify([...TOOLS, LONER])}.entries()) {
			const at = before(60 + nr);
			const brandId = db.brands.insertOne({
				name: tool.name + " Works", slug: tool.slug + "-works",
				website: "https://" + tool.slug + ".example", verified: false,
				createdAt: at, updatedAt: at,
			}).insertedId;
			db.entries.insertOne({
				kind: "tool", name: tool.name, slug: tool.slug, tagline: tool.tagline,
				description: tool.tagline + ". A made-up entry of the test site.",
				body: {
					overview: "It runs jobs at a set time.",
					keyFeatures: ["Runs jobs at a set time", "Tries a failed job again"],
					limitations: "One machine at a time.",
					useCases: "Nightly reports and clean-up jobs.",
				},
				homepageUrl: "https://" + tool.slug + ".example",
				...(tool.stars ? {
					repoUrl: "https://github.com/example/" + tool.slug,
					github: { stars: tool.stars, pushedAt: before(tool.days), starsCheckedAt: now },
				} : {}),
				brandId, categories: ["Automation"], pricing: tool.pricing,
				tags: tool.tags, source: { kind: "manual" }, status: "published",
				viewCount: 0, createdAt: at, publishedAt: at, sharedAt: at, updatedAt: at,
			});
		}
	`);
}

const heading = (page, name) =>
	page.getByRole("heading", { level: 1, name }).first().waitFor();

/** What the head of the open page tells a search engine. */
const headOf = (page) =>
	page.evaluate(() => ({
		canonical: document.querySelector('link[rel="canonical"]')?.href ?? "",
		description:
			document.querySelector('meta[name="description"]')?.content ?? "",
		robots: document.querySelector('meta[name="robots"]')?.content ?? "",
		title: document.title,
		types: [
			...document.querySelectorAll('script[type="application/ld+json"]'),
		].map((script) => JSON.parse(script.textContent)["@type"]),
	}));

const isLeftOut = (head) => head.robots.includes("noindex");

export const scenes = [
	{
		name: "category",
		play: async ({ open, page, shot }) => {
			await open(SHELF);
			await heading(page, "Best automation tools");
			await page.getByText("Ranked by GitHub stars.").first().waitFor();
			await page.getByText("How are they ranked?").waitFor();
			const first = page.getByRole("table").getByRole("row").nth(1);
			assert.match(await first.innerText(), /Tidebell/);
			const head = await headOf(page);
			assert.match(head.title, /^Best automation tools/);
			assert.match(head.description, /Tidebell \(48,210\)/);
			assert.ok(head.types.includes("FAQPage"), "no FAQPage");
			assert.ok(!isLeftOut(head), "the category is left out of the index");
			await shot("category", { fullPage: true });
			await shot("category-top");
		},
	},
	{
		name: "alternatives",
		play: async ({ open, page, shot }) => {
			await open("/tools/tidebell/alternatives");
			const title = `Tidebell alternatives: ${TOOLS.length - 1} tools compared`;
			await heading(page, title);
			const table = page.getByRole("table");
			assert.equal(await table.getByRole("row").count(), TOOLS.length + 1);
			await page.getByRole("link", { name: "Foghorn vs Tidebell" }).waitFor();
			const head = await headOf(page);
			assert.ok(head.title.startsWith(title), head.title);
			assert.ok(!isLeftOut(head), "the alternatives are left out");
			await shot("alternatives", { fullPage: true });
			await shot("alternatives-top");
		},
	},
	{
		name: "too few alternatives",
		play: async ({ open, page, shot }) => {
			await open("/tools/glass-float/alternatives");
			await heading(page, "Glass Float alternatives");
			await page.getByText("Other tools in the same categories").waitFor();
			assert.ok(isLeftOut(await headOf(page)), "a thin page is indexed");
			await shot("thin", { fullPage: true });
			const entry = await page.request.get(`${WEB}/tools/glass-float`);
			assert.ok(
				!(await entry.text()).includes("/tools/glass-float/alternatives"),
				"the entry links its thin page"
			);
		},
	},
	{
		name: "comparison",
		play: async ({ open, page, shot }) => {
			await open("/tools/compare/tidebell-vs-foghorn");
			await page.waitForURL((url) => url.pathname === PAIR);
			await heading(page, "Foghorn vs Tidebell");
			await page.getByRole("cell", { name: "48,210" }).waitFor();
			const head = await headOf(page);
			assert.equal(new URL(head.canonical).pathname, PAIR);
			assert.ok(!isLeftOut(head), "the comparison is left out");
			await shot("comparison", { fullPage: true });
			await shot("comparison-top");
			const other = await page.request.get(
				`${WEB}/tools/compare/glass-float-vs-tidebell`
			);
			assert.equal(other.status(), 404);
		},
	},
	{
		name: "comparisons",
		play: async ({ open, page, shot }) => {
			await open(PAIR);
			const trail = page.getByRole("navigation", { name: "Breadcrumb" });
			await trail.getByRole("link", { name: "Comparisons" }).click();
			await page.waitForURL((url) => url.pathname === "/tools/compare");
			await heading(page, "AI tool comparisons");
			await page.getByRole("link", { name: "Foghorn vs Tidebell" }).waitFor();
			await shot("comparisons");
		},
	},
	{
		name: "entry",
		play: async ({ open, page, shot }) => {
			await open("/tools/tidebell");
			const short = page.getByRole("heading", { name: "Tidebell in short" });
			await short.waitFor();
			await page.getByText("is open source and has 48,210").waitFor();
			const { title } = await headOf(page);
			assert.match(title, /^Tidebell: Job scheduler/);
			await short.scrollIntoViewIfNeeded();
			await shot("entry", { fullPage: true });
		},
	},
	{
		name: "map for assistants",
		play: async ({ page }) => {
			const answer = await page.request.get(`${WEB}/llms.txt`);
			const text = await answer.text();
			for (const part of [
				"[Best automation tools]",
				"[Tidebell alternatives]",
				"[Foghorn vs Tidebell]",
				"Published entries: ",
			]) {
				assert.ok(text.includes(part), `llms.txt has no ${part}`);
			}
			assert.ok(!text.includes("[Glass Float alternatives]"));
		},
	},
];
