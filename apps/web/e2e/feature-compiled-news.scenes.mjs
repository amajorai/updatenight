// Articles that AI compiles from several reports of one story, and the
// newsletter issues between the rows of the home feed (#120). The articles are
// made once, before the browser opens, by the real job of the scraper: it
// reads the made-up feeds and pages and asks the made-up model of
// feature-compiled-news.outside.mjs.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import {
	ARTICLE,
	asked,
	FEEDS,
	MODEL_HOST,
	SOURCES,
	STORIES,
} from "./feature-compiled-news.outside.mjs";
import { API, mongo, mongoJson, REPO, WEB } from "./real-site.stack.mjs";

// The newsletter is public; feature-newsletter sets the same values. The
// writer of the articles is switched on for its own job only (compileNews).
export const switches = {
	NEWSLETTER_PUBLIC_API_URL: API,
	NEWSLETTER_PUBLIC_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: "made-up-secret-only-for-the-test-site-00",
	NEWSLETTER_USESEND_API_KEY: "made-up",
	NEWSLETTER_WRITER: "rules",
};

/** The same place as in real-site.stack.mjs. */
const DATABASE_URL = "mongodb://127.0.0.1:27117/real_site";
const JOB_MS = 180_000;
/** The home page reads the issues again after 300 seconds. */
const ISSUES_MS = 330_000;
const RETRY_MS = 10_000;
const DAY_MS = 86_400_000;
const SATURDAY = 6;
const TALL = 1700;
/**
 * The picture beside a story's outlet is a second link to the outlet, for the
 * mouse only and hidden from screen readers, so it needs no name.
 */
const MOUSE_ONLY =
	'aria-hidden="true" data-hover-card="publisher" tabindex="-1"';

const LABEL = `Compiled by AI from ${SOURCES.length} sources`;
const ANY_LABEL = /Compiled by AI/;
const NOTICE =
	"Our AI wrote this text from the reports below. It can make mistakes, so every sentence names the reports it comes from.";
const SENTENCES = ARTICLE.flat();
/** What the model also says of the other stories, under their own names. */
const REFUSED_WORDS = SENTENCES.slice(1).map(([text]) => text);
const WITHOUT = ["one", "dead", "cut", "down", "wrong"];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const refOf = (url) => `${url}?ref=updatenight`;
const hostOf = (url) => new URL(url).hostname;

/** The stories as the feeds of the makers brought them, 40 minutes ago. */
function addStories() {
	const rows = Object.values(STORIES).map(
		({ name, summary, title, url }, at) => ({
			at,
			sourceKey: url,
			sourceName: name,
			sourceUrl: url,
			summary,
			title,
		})
	);
	const ids = mongoJson(`
		const now = Date.now();
		const rows = ${JSON.stringify(rows)}.map(({ at, ...row }) => {
			const posted = new Date(now - (40 + at) * 60000);
			return { ...row, category: "update", createdAt: posted, ingestedAt: posted, postedAt: posted, source: { kind: "feed" }, status: "published", topics: ["agents"], updatedAt: posted };
		});
		JSON.stringify(Object.values(db.news.insertMany(rows).insertedIds).map(String));
	`);
	return Object.fromEntries(
		Object.keys(STORIES).map((key, at) => [key, ids[at]])
	);
}

/** Runs the scheduled job once, as `bun run bulk auto` does by hand. */
function compileNews() {
	return new Promise((resolve, reject) => {
		const child = spawn(
			"bun",
			[
				"--preload",
				path.join(REPO, "apps/web/e2e/outside.preload.mjs"),
				"packages/scraper/src/bulk/cli.ts",
				"auto",
			],
			{
				cwd: REPO,
				env: {
					...process.env,
					AI_BACKEND: "opencode",
					AUTO_SCRAPE_COMPILE: "true",
					AUTO_SCRAPE_COMPILE_PER_DAY: "24",
					AUTO_SCRAPE_NEWS_FEEDS: FEEDS.join(","),
					BETTER_AUTH_SECRET: "only-for-the-test-site-on-this-machine",
					BETTER_AUTH_URL: API,
					CORS_ORIGIN: WEB,
					DATABASE_URL,
					OPENCODE_API_KEY: "made-up-for-the-test",
					OPENCODE_BASE_URL: `https://${MODEL_HOST}/v1`,
					SITE_URL: WEB,
				},
				stdio: ["ignore", "pipe", "pipe"],
				timeout: JOB_MS,
			}
		);
		let printed = "";
		for (const stream of [child.stdout, child.stderr]) {
			stream.on("data", (chunk) => {
				printed += chunk;
			});
		}
		child.once("error", reject);
		child.once("close", (code) =>
			code === 0
				? resolve(printed)
				: reject(
						new Error(`the job stopped with ${code}: ${printed.slice(-700)}`)
					)
		);
	});
}

/**
 * The job also gives every story its outlet's profile. Only ours may keep
 * one: the other features look at the stories and brands as the seed made them.
 */
async function withoutTraces(ids, work) {
	const before = mongoJson(`JSON.stringify({
		brands: db.brands.find({}, { _id: 1 }).toArray().map(({ _id }) => String(_id)),
		plain: db.news.find({ brandId: { $exists: false } }, { _id: 1 }).toArray().map(({ _id }) => String(_id)),
	})`);
	const mine = Object.values(ids);
	const others = before.plain.filter((id) => !mine.includes(id));
	try {
		return await work();
	} finally {
		mongo(`
			const ids = (list) => list.map((id) => new ObjectId(id));
			db.news.updateMany({ _id: { $in: ids(${JSON.stringify(others)}) } }, { $unset: { brandId: "" } });
			const used = db.news.distinct("brandId");
			db.brands.deleteMany({ _id: { $nin: [...ids(${JSON.stringify(before.brands)}), ...used] } });
		`);
	}
}

/** What the job wrote down: its own numbers, and what each story became. */
const readResult = (ids) =>
	mongoJson(`
		const ids = ${JSON.stringify(ids)};
		const job = db.scrapejobs.find({ sourceKind: "auto" }).sort({ createdAt: -1 }).limit(1).toArray()[0];
		const stories = Object.fromEntries(Object.entries(ids).map(([key, id]) => {
			const { compiled, compileState } = db.news.findOne({ _id: new ObjectId(id) });
			return [key, { compiled, state: compileState }];
		}));
		JSON.stringify({ counts: job?.stats?.compiled, status: job?.status, stories });
	`);

/**
 * A day no other issue is for: the weekly one goes out on Saturdays, and
 * feature-newsletter makes one for today and for every week before it.
 */
function issueDay() {
	const yesterday = new Date(Date.now() - DAY_MS);
	const day =
		yesterday.getUTCDay() === SATURDAY
			? new Date(yesterday.getTime() - DAY_MS)
			: yesterday;
	return day.toISOString().slice(0, 10);
}

const DAY = issueDay();
const ISSUE = {
	href: `/newsletter/weekly-${DAY}`,
	intro:
		"A quiet week by the harbour: one build tool became much faster, and a small lab opened its doors.",
	preheader: "One faster build tool, and a museum of strange error messages.",
	slug: `weekly-${DAY}`,
	subject: "The week the build tools woke up",
};

/** A sent weekly issue; feature-newsletter empties the archive in each view. */
function sendIssue() {
	const { good, one } = STORIES;
	const news = [good, one].map(({ name, summary, title, url }) => ({
		blurb: summary,
		newsId: "0".repeat(24),
		postedAt: new Date().toISOString(),
		sourceName: name,
		sourceUrl: url,
		title,
		url,
	}));
	const { intro, preheader, slug, subject } = ISSUE;
	const content = { intro, news, preheader, subject, tools: [], trending: [] };
	mongo(`
		const now = new Date();
		db.newsletterissues.updateOne(
			{ slug: ${JSON.stringify(slug)} },
			{
				$set: { content: ${JSON.stringify(content)}, sentAt: now, status: "sent", updatedAt: now },
				$setOnInsert: { createdAt: now, kind: "weekly", links: [], periodKey: ${JSON.stringify(DAY)}, scheduledAt: now, windowEnd: now, windowStart: new Date(now.getTime() - 7 * ${DAY_MS}), writer: "rules" },
			},
			{ upsert: true }
		);
	`);
}

export async function prepare() {
	// What goes wrong here belongs to these scenes, not to the other features.
	try {
		const ids = addStories();
		const printed = await withoutTraces(ids, compileNews);
		const result = { ...readResult(ids), printed };
		sendIssue();
		// The home page keeps the issues it reads now for five minutes.
		await fetch(`${WEB}/`).catch(() => null);
		return { ids, ...result };
	} catch (error) {
		return { problem: String(error.stack ?? error) };
	}
}

/** What prepare made, or the reason why there is nothing to look at. */
function made(site) {
	const all = site["compiled-news"];
	assert.ok(!all.problem, all.problem);
	return all;
}

/** Away from the bars at the top and the bottom of a phone. */
const toMiddle = (part) =>
	part.evaluate((element) => element.scrollIntoView({ block: "center" }));

const hrefOf = (id) => `/news/${id}`;

/** The words stand there in full, not cut short with dots. */
async function whole(label) {
	await label.waitFor();
	assert.equal((await label.textContent()).trim(), LABEL);
	const cut = await label.evaluate(
		({ clientWidth, scrollWidth }) => scrollWidth - clientWidth
	);
	assert.ok(cut <= 1, `"${LABEL}" is cut short by ${cut} px`);
}

/** The row or card whose title opens the story here; `has` looks inside it. */
const storyRow = (page, heading, id) =>
	page.locator("main article").filter({
		has: page.locator(`${heading} a[href="${hrefOf(id)}"]`),
	});

/** The page scrolls inside itself, so a whole one needs a taller window. */
async function tall(page, view, take) {
	await page.setViewportSize({ height: TALL, width: view.width });
	await take();
	await page.setViewportSize({ height: view.height, width: view.width });
}

const issueRow = (page) =>
	page
		.locator("main article")
		.filter({ has: page.locator(`a[href="${ISSUE.href}"]`) });

/** Opens the feed until it has the issue: it may keep an older list a while. */
async function feedWithIssue(open, page) {
	const end = Date.now() + ISSUES_MS;
	for (;;) {
		sendIssue();
		await open("/");
		const there = await issueRow(page)
			.waitFor({ timeout: 5000 })
			.then(() => true)
			.catch(() => false);
		if (there) {
			return issueRow(page);
		}
		assert.ok(Date.now() < end, "the feed never showed the newsletter issue");
		await pause(RETRY_MS);
	}
}

/** The article and everything a reader needs to check it. */
async function checkArticle(page) {
	const { title, url } = STORIES.good;
	await page.getByRole("heading", { level: 1, name: title }).waitFor();
	const region = page.getByRole("region", { exact: true, name: LABEL });
	const heading = region.getByRole("heading", { exact: true, name: LABEL });
	await heading.waitFor();
	const words = await region.textContent();
	assert.ok(words.includes(NOTICE), "the note about the AI is missing");
	for (const [text] of SENTENCES) {
		assert.ok(words.includes(text), `the article lost "${text}"`);
	}
	assert.ok(
		words.indexOf(NOTICE) < words.indexOf(SENTENCES[0][0]),
		"the article starts before it says who wrote it"
	);
	await region.getByRole("heading", { exact: true, name: "Sources" }).waitFor();
	const list = region.getByRole("listitem");
	assert.equal(await list.count(), SOURCES.length);
	for (const [at, source] of SOURCES.entries()) {
		const link = list.nth(at).getByRole("link");
		assert.equal((await link.textContent()).trim(), source.name);
		assert.equal(await link.getAttribute("href"), refOf(source.url));
		assert.equal(await link.getAttribute("target"), "_blank");
		assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
		const named = SENTENCES.filter(([, from]) => from.includes(at + 1)).length;
		assert.equal(
			await region.locator(`a[href="${refOf(source.url)}"]`).count(),
			named + 1,
			`${source.name} is not named behind each of its sentences`
		);
	}
	const read = page.getByRole("link", { name: `Read on ${hostOf(url)}` });
	assert.equal(await read.getAttribute("href"), refOf(url));
	assert.equal(await page.getByText("Also covered by").count(), 0);
	const data = await page
		.locator('script[type="application/ld+json"]')
		.allTextContents();
	const [article] = JSON.parse(data.find((it) => it.includes("NewsArticle")));
	assert.equal(article.author.name, "Update Night");
	const from = SOURCES.map((source) => source.url);
	assert.deepEqual(article.isBasedOn, from);
	return region;
}

/** What the job must have done with each story. */
function checkJob({ counts, printed, status, stories }) {
	assert.equal(status, "done");
	const { linked, skipped, ...rest } = counts ?? {};
	assert.deepEqual(
		rest,
		{ asked: 4, compiled: 1, failed: 2, refused: 1 },
		`the job says ${JSON.stringify(counts)}`
	);
	assert.match(printed, /^articles: .*compiled 1, failed 2, refused 1/m);
	assert.ok(linked >= 6 && skipped >= 1, JSON.stringify(counts));
	assert.equal(stories.good.compiled?.sources.length, SOURCES.length);
	for (const key of WITHOUT) {
		assert.ok(!stories[key].compiled, `${key} has an article`);
	}
	// Nothing was asked, so nothing was paid, with too little to write from.
	assert.ok(!stories.one.state, "a story with one source was looked at");
	assert.equal(stories.dead.state?.skip, "too-little-material");
	for (const { title } of [STORIES.one, STORIES.dead]) {
		assert.ok(!asked.some((text) => text.includes(title)), `asked: ${title}`);
	}
	for (const key of ["cut", "down", "wrong"]) {
		assert.ok(stories[key].state?.askedAt, `${key} was never asked`);
	}
}

export const scenes = [
	{
		// First, while the home page still has the list prepare made it read.
		expected: [MOUSE_ONLY],
		name: "issue-in-feed",
		play: async ({ open, page, shot, site, view }) => {
			made(site);
			const row = await feedWithIssue(open, page);
			const words = await row.innerText();
			for (const part of [
				"Update Night",
				"Weekly digest",
				ISSUE.subject,
				ISSUE.preheader,
				"Read the issue",
			]) {
				assert.ok(words.includes(part), `the row does not say "${part}"`);
			}
			await toMiddle(row);
			await shot("1-issue-in-feed");
			// The other feature may have emptied the archive since.
			sendIssue();
			// Anywhere on the row, as a finger would.
			await row.getByText("Read the issue").click({ force: true });
			await page.waitForURL(`**${ISSUE.href}`);
			await page
				.getByRole("heading", { level: 1, name: ISSUE.subject })
				.waitFor();
			await page.getByText(ISSUE.intro).waitFor();
			await page.getByRole("link", { name: "All issues" }).waitFor();
			await tall(page, view, () => shot("2-issue-open"));
			await page.goBack();
			await issueRow(page).waitFor();
		},
	},
	{
		expected: [MOUSE_ONLY],
		name: "article-in-feed",
		play: async ({ context, open, page, shot, site }) => {
			const { ids } = made(site);
			// The feed starts with the ten newest stories.
			mongo(
				`db.news.updateOne({ _id: new ObjectId("${ids.good}") }, { $set: { postedAt: new Date() } })`
			);
			await open("/");
			const row = storyRow(page, "h3", ids.good);
			const link = row.locator("h3 a");
			await row.waitFor();
			await whole(row.getByText(LABEL, { exact: true }));
			assert.equal(await link.getAttribute("target"), null);
			await toMiddle(row);
			await shot("3-article-in-feed");
			await link.click();
			await page.waitForURL(`**${hrefOf(ids.good)}`);
			await page.getByRole("region", { exact: true, name: LABEL }).waitFor();
			assert.equal(context.pages().length, 1, "it opened a second tab");
			await page.goBack();
			await row.waitFor();
		},
	},
	{
		as: "ada",
		expected: [MOUSE_ONLY],
		name: "news-page",
		play: async ({ open, page, shot, site }) => {
			const { ids } = made(site);
			await open("/news");
			const card = storyRow(page, "h2", ids.good);
			await card.waitFor();
			await whole(card.getByText(LABEL, { exact: true }));
			for (const key of WITHOUT) {
				const { title, url } = STORIES[key];
				const plain = page.locator("main article").filter({ hasText: title });
				assert.equal(await plain.getByText(ANY_LABEL).count(), 0, title);
				const out = plain.locator("h2 a");
				assert.equal(await out.getAttribute("href"), refOf(url));
				assert.equal(await out.getAttribute("target"), "_blank");
			}
			await toMiddle(card);
			await shot("4-news-page");
		},
	},
	{
		name: "article",
		play: async ({ open, page, shot, site, view }) => {
			const { ids } = made(site);
			await open(hrefOf(ids.good));
			await checkArticle(page);
			await shot("5-article");
			await tall(page, view, () => shot("6-article-whole"));
			await page.reload();
			const region = await checkArticle(page);
			await toMiddle(region.getByRole("listitem").last());
			await shot("7-sources");
		},
	},
	{
		// One source, a page that is gone, and three ways the model fails.
		name: "no-article",
		play: async ({ open, page, shot, site }) => {
			const all = made(site);
			checkJob(all);
			for (const [at, key] of WITHOUT.entries()) {
				const { summary, title, url } = STORIES[key];
				await open(hrefOf(all.ids[key]));
				await page.getByRole("heading", { level: 1, name: title }).waitFor();
				const words = await page.locator("main").innerText();
				assert.ok(words.includes(summary), `${key} has no summary`);
				assert.ok(words.includes(`Read on ${hostOf(url)}`), `${key}: no link`);
				assert.ok(!ANY_LABEL.test(words), `${key} says AI compiled it`);
				for (const text of REFUSED_WORDS) {
					assert.ok(!words.includes(text), `${key} shows "${text}"`);
				}
				// The second report is still named, as a link and nothing more.
				assert.equal(
					await page
						.getByRole("link", { exact: true, name: SOURCES[1].name })
						.count(),
					key === "one" ? 0 : 1,
					`${key}: also covered by`
				);
				await shot(`${8 + at}-no-article-${key}`);
			}
		},
	},
	{
		as: "root",
		name: "scrape-page",
		play: async ({ open, page, shot }) => {
			await open("/admin/scrape");
			const run = page.getByText("articles: 1 written, 1 refused, 2 failed");
			await run.waitFor();
			await toMiddle(run);
			await shot("13-scrape-page");
		},
	},
];
