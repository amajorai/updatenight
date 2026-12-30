// Small labels and charts that can be read (#378): the drawn colour of every
// bar and line against its panel, and the small grey text of the shared page
// parts against what is behind it, in light and in dark. In dark the charts
// keep the colours they had.

import assert from "node:assert/strict";
import { API, mongoJson } from "./real-site.stack.mjs";

export const switches = {
	NEWSLETTER_PUBLIC_API_URL: API,
	NEWSLETTER_PUBLIC_ENABLED: "true",
};

/** The least contrast of WCAG AA: of small text, and of a part of a chart. */
const TEXT = 4.5;
const MARK = 3;
/** The colours of the charts; those of dark are from before #378. */
const COLORS = {
	amber: { dark: "#f59e0b", light: "#ea580c" },
	blue: { dark: "#0ea5e9", light: "#0284c7" },
	green: { dark: "#10b981", light: "#047857" },
	rose: { dark: "#f43f5e", light: "#f43f5e" },
	violet: { dark: "#8b5cf6", light: "#8b5cf6" },
	yellow: { dark: "#fbbf24", light: "#ea580c" },
};
const BARS = ".recharts-bar-rectangle path";
const LINE = ".recharts-line-curve";
/** Not the empty one that waits for messages. */
const SECTIONS = "section:not([aria-live])";
const AREA = ".recharts-area-curve";
const STACK = ["blue", "green", "yellow"];
const LEGEND =
	/^Each bar, from the bottom up:\s*Entries\s*[\d,]+\s*Posts\s*[\d,]+\s*News\s*[\d,]+$/;

/** A month of views and follows for Harbour Tools and for Cy. */
export function prepare({ catalog, news, post }) {
	return mongoJson(`
		const DAY = 86400000;
		const now = Date.now();
		const ago = (days) => new Date(now - days * DAY - 60000);
		const dayOf = (days) => new Date(now - days * DAY + 8 * 3600000).toISOString().slice(0, 10);
		const cy = db.builderprofiles.findOne({ handle: "cy-new" });
		const brand = db.brands.findOne({ slug: ${JSON.stringify(catalog.entries.brand)} });
		const base = db.communityposts.findOne({ _id: ObjectId(${JSON.stringify(post)}) });
		const own = {
			...base, _id: new ObjectId(), authorHandle: cy.handle, authorId: cy.userId, authorName: cy.displayName,
			body: "A reader of long logs, and how it is doing.", createdAt: ago(12), updatedAt: ago(12),
			likedBy: [], replyCount: 0, uniqueViewCount: 9, viewCount: 60,
		};
		db.communityposts.insertOne(own);
		const row = (nr, days) => ({
			userId: null, ipHash: "made-up-co-" + (nr % 9), dedupKey: "made-up-co-" + days + "-" + nr,
			createdAt: ago(days), updatedAt: ago(days),
		});
		const entries = [];
		const pages = [];
		for (let days = 0; days < 28; days += 1) {
			for (let nr = 0; nr < 4 + ((days * 5) % 7); nr += 1) {
				entries.push({ ...row(nr, days), entryId: ObjectId(${JSON.stringify(catalog.entries.tool.id)}) });
			}
			const page = (kind, targetId, many) => {
				for (let nr = 0; nr < many; nr += 1) {
					const one = row(nr, days);
					pages.push({ ...one, dedupKey: one.dedupKey + "-" + kind, kind, targetId });
				}
			};
			page("news", ObjectId(${JSON.stringify(news)}), 3 + (days % 4));
			page("profile", cy._id, 2 + (days % 5));
			if (days < 12) {
				page("post", own._id, 3 + ((days * 3) % 5));
			}
			db.userinsightdays.updateOne({ userId: cy.userId, day: dayOf(days) }, { $set: {
				likes: 1 + (days % 4), linkClicks: days % 3, postViews: 3, profileViews: 2 + (days % 5), shares: 1, viewers: 2 + (days % 3),
			} }, { upsert: true });
		}
		db.views.insertMany(entries);
		db.contentviews.insertMany(pages);
		// They came and went again, so nobody has to follow them now.
		const follows = (targetKind, targetId) => Array.from({ length: 20 }, (_, at) => ({
			targetKind, targetId, day: dayOf(at + 1), follows: at < 10 ? 0 : 2, unfollows: at < 10 ? 2 : 0,
		}));
		db.followdays.insertMany([...follows("person", cy.userId), ...follows("publisher", String(brand._id))]);
		const since = dayOf(80);
		db.insightstates.updateOne({ _id: "insights" }, { $min: { countedSince: since, followsSince: since, viewsSince: since } }, { upsert: true });
		JSON.stringify({ post: String(own._id) });
	`);
}

/**
 * Runs in the page: the contrast of these elements with all that is painted
 * behind them. With `texts`, of every small text inside them.
 */
function read(roots, { property, texts }) {
	const context = document.createElement("canvas").getContext("2d", {
		willReadFrequently: true,
	});
	const paint = (color) => {
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
	};
	const light = (parts) => {
		const [red, green, blue] = parts
			.map((part) => part / 255)
			.map((part) =>
				part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
			);
		return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	};
	const isText = (node) =>
		[...node.childNodes].some(
			(child) => child.nodeType === Node.TEXT_NODE && child.data.trim()
		) && Number.parseFloat(getComputedStyle(node).fontSize) < 24;
	// Words for a screen reader alone are in a box of one pixel.
	const isSeen = (node) =>
		[...node.getClientRects()].some((box) => box.width > 1 && box.height > 1);
	const nodes = texts
		? roots
				.flatMap((root) => [root, ...root.querySelectorAll("*")])
				.filter((node) => isText(node) && isSeen(node))
		: roots;
	return nodes.map((node) => {
		const behind = [];
		for (let at = node; at; at = at.parentElement) {
			behind.unshift(getComputedStyle(at).backgroundColor);
		}
		if (property === "backgroundColor") {
			behind.pop();
		}
		const ink = node instanceof SVGElement ? "fill" : "color";
		const ground = light(["#fff", ...behind].map(paint).at(-1));
		const color = paint(getComputedStyle(node)[property ?? ink]);
		const { bottom, left } = node.getBoundingClientRect();
		const [low, high] = [ground, light(color)].sort((a, b) => a - b);
		return {
			bottom,
			color: `#${color.map((part) => part.toString(16).padStart(2, "0")).join("")}`,
			contrast: (high + 0.05) / (low + 0.05),
			left,
			text: node.textContent.trim().slice(0, 40),
		};
	});
}

const least = (found) => Math.min(...found.map((one) => one.contrast));

/** The chart has these colours and no others, each clear on its panel. */
async function checkMarks({ chart, marks, name, names, property, view }) {
	const drawn = chart.locator(marks);
	await drawn.first().waitFor({ state: "attached" });
	const found = await drawn.evaluateAll(read, { property });
	const wanted = names.map((color) => COLORS[color][view.colorScheme]);
	assert.deepEqual(
		[...new Set(found.map((one) => one.color))].sort(),
		wanted.sort(),
		`the colours of ${name}`
	);
	console.log(`${view.name} ${name}: ${least(found).toFixed(2)}`);
	assert.ok(least(found) >= MARK, `${name} has only ${least(found)}`);
	return found;
}

/** Every small text inside `place` is clear. */
async function checkTexts({ name, place, view }) {
	await place.first().waitFor();
	const found = await place.evaluateAll(read, { texts: true });
	assert.ok(found.length > 0, `no small text in ${name}`);
	console.log(`${view.name} text of ${name}: ${least(found).toFixed(2)}`);
	assert.deepEqual(
		found
			.filter((one) => one.contrast < TEXT)
			.map((one) => `${one.contrast.toFixed(2)} ${one.text}`),
		[],
		`text of ${name} that is hard to read`
	);
}

const chartOf = (page, name) => page.getByRole("img", { exact: true, name });
const middle = (place) =>
	place.evaluate((node) => node.scrollIntoView({ block: "center" }));

/** The page has the theme that is measured. */
async function checkTheme(page, view) {
	const dark = await page.evaluate(() =>
		document.documentElement.classList.contains("dark")
	);
	assert.equal(dark, view.colorScheme === "dark", "the page has another theme");
}

/** The chart of the admin stats: three colours, and words for their order. */
async function checkStats(page, view) {
	await checkTheme(page, view);
	const chart = chartOf(page, "Views per day, the last 30 days");
	const found = await checkMarks({
		chart,
		marks: BARS,
		name: "admin stats",
		names: STACK,
		property: "fill",
		view,
	});
	const full = [...new Set(found.map((one) => Math.round(one.left)))]
		.map((left) => found.filter((one) => Math.round(one.left) === left))
		.filter((day) => day.length === STACK.length);
	assert.ok(full.length > 5, `${full.length} days have all three kinds`);
	for (const day of full) {
		assert.deepEqual(
			day.sort((a, b) => b.bottom - a.bottom).map((one) => one.color),
			STACK.map((color) => COLORS[color][view.colorScheme]),
			"a bar has another order than the words"
		);
	}
	const legend = page.getByText("Each bar, from the bottom up:").locator("..");
	assert.match((await legend.innerText()).trim(), LEGEND);
	const dots = await legend
		.locator(".rounded-full")
		.evaluateAll(read, { property: "backgroundColor" });
	assert.equal(dots.length, STACK.length);
	assert.ok(least(dots) >= MARK, `a dot has only ${least(dots)}`);
	await checkTexts({
		name: "admin stats",
		place: page.locator(SECTIONS),
		view,
	});
}

/** The insights: the four numbers, then the followers, each with its chart. */
const NUMBERS = [
	["Views", "blue"],
	["Viewers", "violet"],
	["Net followers", "green"],
	["Interactions", "amber"],
];
const FOLLOWS = [
	["Overall", "Followers", "green", LINE],
	["Follows", "Follows", "green", BARS],
	["Unfollows", "Unfollows", "rose", BARS],
];

export const scenes = [
	{
		as: "root",
		name: "admin",
		play: async ({ open, page, shot, view }) => {
			await open("/admin/stats?days=30");
			await checkStats(page, view);
			await shot("1-admin-stats");
			await middle(chartOf(page, "Views per day, the last 30 days"));
			await shot("2-admin-stats-chart");
			await page.reload();
			await checkStats(page, view);

			await open("/admin/newsletter");
			const growth = page.getByRole("img", {
				name: "Subscriber growth chart.",
			});
			await checkMarks({
				chart: growth,
				marks: AREA,
				name: "newsletter readers",
				names: ["green"],
				property: "stroke",
				view,
			});
			await checkTexts({
				name: "a line under an admin section",
				place: page.getByText("Readers at the end of each day of the last 90"),
				view,
			});
			await middle(growth);
			await shot("3-admin-newsletter");

			const phone = view.width < 500;
			if (phone) {
				await page.getByRole("button", { exact: true, name: "More" }).click();
			}
			await checkTexts({
				name: "the group names of the admin menu",
				place: phone
					? page.locator('nav[aria-label="More admin sections"] h3')
					: page.locator('nav[aria-label="Admin"] span'),
				view,
			});
			await shot("4-admin-menu");
		},
	},
	{
		as: "ada",
		name: "publisher",
		play: async ({ open, page, shot, site, view }) => {
			await open(`/publishers/${site.catalog.entries.brand}/stats?days=30`);
			await checkTheme(page, view);
			const followers = chartOf(page, "Followers per day");
			await checkMarks({
				chart: followers,
				marks: LINE,
				name: "followers of a publisher",
				names: ["green"],
				property: "stroke",
				view,
			});
			const views = chartOf(page, "Views per day");
			await checkMarks({
				chart: views,
				marks: BARS,
				name: "views of a publisher",
				names: ["blue"],
				property: "fill",
				view,
			});
			await checkTexts({
				name: "publisher stats",
				place: page.locator(SECTIONS),
				view,
			});
			await middle(followers);
			await shot("5-publisher-followers");
			await middle(views);
			await shot("6-publisher-views");
		},
	},
	{
		as: "cy",
		name: "insights",
		play: async ({ open, page, shot, site, view }) => {
			await open("/insights?range=30");
			await checkTheme(page, view);
			for (const [label, color] of NUMBERS) {
				const button = page
					.locator("button[aria-pressed]")
					.filter({ has: page.getByText(label, { exact: true }) });
				await button.click();
				const chart = chartOf(page, `${label} per day`);
				await checkMarks({
					chart,
					marks: BARS,
					name: label,
					names: [color],
					property: "fill",
					view,
				});
				// The colour of the button changes slowly.
				await page.waitForTimeout(400);
				await checkTexts({ name: `the number ${label}`, place: button, view });
				await shot(`7-insights-${color}`);
			}
			for (const [pill, label, color, marks] of FOLLOWS) {
				await page.getByRole("button", { exact: true, name: pill }).click();
				const chart = chartOf(page, `${label} per day`);
				await checkMarks({
					chart,
					marks,
					name: label,
					names: [color],
					property: marks === LINE ? "stroke" : "fill",
					view,
				});
				await middle(chart);
				await shot(`8-insights-${pill.toLowerCase()}`);
			}

			await open(`/posts/${site.contrast.post}/stats?days=30`);
			const views = chartOf(page, "Views per day");
			await checkMarks({
				chart: views,
				marks: BARS,
				name: "views of a post",
				names: ["blue"],
				property: "fill",
				view,
			});
			await checkTexts({
				name: "the chart of a post over time",
				place: page.locator("figure:has(figcaption)").first(),
				view,
			});
			await checkTexts({
				name: "a quiet link",
				place: page.getByRole("link", { exact: true, name: "All your stats" }),
				view,
			});
			await middle(views);
			await shot("9-post-stats");
		},
	},
	{
		name: "labels",
		play: async ({ open, page, shot, view }) => {
			await open("/pricing");
			await checkTheme(page, view);
			await checkTexts({
				name: "the label above a title",
				place: page.locator("p:has(+ h1)"),
				view,
			});
			await shot("10-pricing");
			await open("/newsletter");
			await checkTexts({
				name: "the label above a card",
				place: page.getByText("Free · every Saturday", { exact: true }),
				view,
			});
			await middle(page.getByText("Free · every Saturday", { exact: true }));
			await shot("11-newsletter");
		},
	},
];
