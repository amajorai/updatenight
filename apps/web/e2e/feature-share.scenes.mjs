// The share cards and the search data of the directory, publisher, people and
// news pages (#157): what a link looks like when it is shared, and what a
// search engine reads.

import { addOutlets, LOGOS, LONG_NAME } from "./feature-extra.data.mjs";
import { mongo, mongoJson, WEB } from "./real-site.stack.mjs";

const LONG_LINE =
	"Reads very long logs from many machines at once, puts them in order, says in plain words what went wrong and which change most likely did it";
const OLD = "new Date(Date.now() - 50 * 86400000)";

export function prepare(site) {
	addOutlets();
	mongo(`
		const one = db.entries.findOne({ slug: "harbour-tool-1" });
		const { _id, brandId, dedupeKeys, ...rest } = one;
		db.entries.insertOne({
			...rest, slug: "share-long", name: ${JSON.stringify(LONG_NAME)}, tagline: ${JSON.stringify(LONG_LINE)},
			description: ${JSON.stringify(`${LONG_LINE}. ${LONG_LINE}.`)}, homepageUrl: "https://example.com/share-long",
			logo: "https://${LOGOS}/tool/long.svg", github: { stars: 12345 }, publishedAt: ${OLD}, sharedAt: ${OLD}, createdAt: ${OLD},
		});
	`);
	const outlet = mongoJson(
		`JSON.stringify(String(db.news.findOne({ sourceUrl: "https://outlet-0.example/story-0" })._id))`
	);
	const { catalog } = site;
	const { agent, mcp, skill, tool } = catalog.entries;
	const cards = [
		"/og",
		`/og/tool/${tool.slug}`,
		"/og/tool/share-long",
		`/og/skill/${skill.slug}`,
		`/og/mcp/${mcp.slug}`,
		"/og/publisher/harbour-tools",
		"/og/publisher/outlet-0",
		"/og/publisher/outlet-4",
		`/og/news/${site.news}`,
		`/og/news/${outlet}`,
		"/og/person/ada",
		`/og/post/${site.post}`,
		`/og/project/${site.project}`,
		`/og/stack/${catalog.stack}`,
	];
	const pages = [
		"/",
		"/directory",
		"/directory?type=tools",
		"/directory?type=agents",
		"/news",
		`/news/${site.news}`,
		`/news/${outlet}`,
		"/publishers",
		"/publishers?kind=outlets",
		"/publishers/harbour-tools",
		"/publishers/outlet-0",
		"/publishers/outlet-2",
		`/tools/${tool.slug}`,
		"/tools/share-long",
		`/agents/${agent.slug}`,
		`/skills/${skill.slug}`,
		`/mcp/${mcp.slug}`,
		"/people/ada",
		"/libraries",
	];
	return { cards, pages };
}

/** Runs in the page: what a search engine and a chat app read of it. */
function readHead() {
	const meta = (name) =>
		document
			.querySelector(`meta[property="${name}"], meta[name="${name}"]`)
			?.getAttribute("content") ?? "";
	return {
		canonical: document.querySelector('link[rel="canonical"]')?.href ?? "",
		card: meta("twitter:card"),
		data: [
			...document.querySelectorAll('script[type="application/ld+json"]'),
		].map((script) => script.textContent),
		description: meta("description"),
		h1: document.querySelectorAll("h1").length,
		image: meta("og:image"),
		ogTitle: meta("og:title"),
		robots: meta("robots"),
		title: document.title,
	};
}

/** Every type named in the structured data, however deep. */
function typesOf(node) {
	if (Array.isArray(node)) {
		return node.flatMap(typesOf);
	}
	if (node && typeof node === "object") {
		return [node["@type"], ...Object.values(node).flatMap(typesOf)]
			.flat()
			.filter((one) => typeof one === "string" && one !== "");
	}
	return [];
}

/** The made-up pages say little of themselves; a real one says more. */
const SHORTEST = 15;
const LONGEST = 170;

/** What is missing or wrong in the head of one page. */
async function faultsOf(head) {
	const found = [];
	if (head.title.length < 10 || head.title.includes("undefined")) {
		found.push(`title "${head.title}"`);
	}
	const { length } = head.description;
	if (length < SHORTEST || length > LONGEST) {
		found.push(`description of ${length} letters`);
	}
	if (!head.canonical.startsWith(WEB)) {
		found.push(`canonical "${head.canonical}"`);
	}
	if (head.card !== "summary_large_image") {
		found.push(`twitter card "${head.card}"`);
	}
	const answer = await fetch(head.image).catch(() => null);
	const type = answer?.headers.get("content-type") ?? "nothing";
	if (!(answer?.ok && type.startsWith("image/"))) {
		found.push(`share card ${head.image} answers ${answer?.status} ${type}`);
	}
	for (const text of head.data) {
		try {
			JSON.parse(text);
		} catch {
			found.push("structured data that is no JSON");
		}
		if (text.includes("undefined") || text.includes('":null')) {
			found.push(`structured data with an empty value: ${text.slice(0, 200)}`);
		}
	}
	return found;
}

/** Chrome left the sheet above the screen, not every time (#448). */
const TIMES = 4;

/** On a phone: "…", then Share. The sheet has to be on the screen. */
async function openShareSheet({ open, page, path }) {
	await open(path);
	await page
		.getByRole("button", { exact: true, name: "More actions" })
		.filter({ visible: true })
		.first()
		.click();
	await page
		.locator("[data-slot=drop-drawer-item]", { hasText: "Share" })
		.first()
		.click();
	const sheet = page.locator("[data-share-drawer] > [data-slot=drawer-card]");
	await sheet.waitFor();
	const { height, width } = page.viewportSize();
	const isOn = (box) =>
		box && box.y >= 0 && box.y + box.height <= height && box.width >= width / 2;
	// A busy machine starts the slide late; a sheet that stays away still fails.
	let box = null;
	for (let tries = 0; tries < 20 && !isOn(box); tries++) {
		await page.waitForTimeout(250);
		box = await sheet.boundingBox();
	}
	// On the screen, and it stays there.
	await page.waitForTimeout(500);
	box = await sheet.boundingBox();
	if (!isOn(box)) {
		throw new Error(`the share sheet is at ${JSON.stringify(box)}`);
	}
}

export const scenes = [
	{
		name: "phone-sheet",
		play: async ({ open, page, shot, site, view }) => {
			if (view.width > 640) {
				return;
			}
			const path = `/tools/${site.catalog.entries.tool.slug}`;
			for (let time = 0; time < TIMES; time++) {
				await openShareSheet({ open, page, path });
			}
			await shot("phone-sheet");
		},
	},
	{
		name: "cards",
		play: async ({ open, page, shot, site, view }) => {
			const { cards } = site.share;
			await page.route(`${WEB}/made-up-cards`, (route) =>
				route.fulfill({
					body: `<!doctype html><title>Cards</title><body style="margin:16px;background:${view.colorScheme === "dark" ? "#111" : "#eee"};display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">${cards.map((src) => `<img alt="${src}" src="${src}" style="width:100%">`).join("")}`,
					contentType: "text/html",
				})
			);
			await open("/made-up-cards");
			const sizes = await page
				.locator("img")
				.evaluateAll((all) =>
					all.map(
						(one) => `${one.alt} ${one.naturalWidth}x${one.naturalHeight}`
					)
				);
			await shot("1-cards", { fullPage: true });
			const wrong = sizes.filter((one) => !one.endsWith("1200x630"));
			if (wrong.length > 0) {
				throw new Error(`cards of another size: ${wrong.join(", ")}`);
			}
			if (view.name !== "1440-light") {
				return;
			}
			await page.setViewportSize({ height: 630, width: 1200 });
			for (const src of cards) {
				await page.goto(`${WEB}${src}`);
				await page.screenshot({
					path: `${process.env.REAL_SITE_OUT ?? "screenshots/site"}/share/1440-light/card${src.replaceAll("/", "-")}.jpg`,
					quality: 75,
					type: "jpeg",
				});
			}
		},
	},
	{
		name: "search-data",
		play: async ({ open, page, shot, site, view }) => {
			const wrong = [];
			const seen = new Map();
			for (const address of site.share.pages) {
				await open(address);
				await page.locator("h1").first().waitFor({ state: "attached" });
				const head = await page.evaluate(readHead);
				const types = [
					...new Set(head.data.flatMap((text) => typesOf(JSON.parse(text)))),
				];
				if (view.name === "1440-light") {
					console.log(
						`head ${address}: "${head.title}" | ${head.description} | ${head.canonical} | ${head.robots} | ${head.image} | h1 ${head.h1} | ${types.join(" ")}`
					);
					for (const fault of await faultsOf(head)) {
						wrong.push(`${address}: ${fault}`);
					}
					if (head.h1 !== 1) {
						wrong.push(`${address}: ${head.h1} main headings`);
					}
					const twin = seen.get(head.title);
					// The kinds of publisher are one page with a filter.
					if (twin && !address.includes("?kind=")) {
						wrong.push(`${address}: the title of ${twin}`);
					}
					seen.set(head.title, address);
				}
			}
			await shot("2-last-page");
			if (wrong.length > 0) {
				throw new Error(wrong.join("\n"));
			}
		},
	},
];
