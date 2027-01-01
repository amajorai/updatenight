// What the numbers of a profile say from five viewers on (#262): who viewed,
// when and from where, new followers and clicks on the website. Nothing is
// put in the database: six made-up visitors really open the pages.

import assert from "node:assert/strict";
import { WEB } from "./real-site.stack.mjs";

const WEBSITE = "https://example.org/";
const WORDS = "Tide gauge notes for the harbour";
/** A browser that plays by itself names itself a bot, and bots do not count. */
const AGENT =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const SETTLE_MS = 1500;
let visited = false;

/** Mara wrote one post and has a website. Three others have accounts. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const made = {};
	for (const [name, handle] of [
		["Mara Gauge", "mara-gauge"],
		["Nia Sluice", "nia-sluice"],
		["Odo Capstan", "odo-capstan"],
		["Pell Mooring", "pell-mooring"],
	]) {
		const person = new Person(name, handle);
		await person.join();
		await person.profile(
			handle === "mara-gauge" ? { websiteUrl: WEBSITE } : {}
		);
		made[handle] = person;
	}
	const answer = await made["mara-gauge"].call("POST", "/community/feed", {
		body: WORDS,
		type: "discussion",
	});
	Object.assign(people, made);
	return { post: answer?.id ?? answer?.post?.id };
}

/** One visitor in a browser of their own, signed in or from an address. */
async function visit(browser, { address, country, person }, steps) {
	const context = await browser.newContext({
		// As our proxy sends them.
		extraHTTPHeaders: {
			"cf-ipcountry": country,
			...(address ? { "x-forwarded-for": address } : {}),
		},
		serviceWorkers: "block",
		userAgent: AGENT,
		viewport: { height: 900, width: 1440 },
	});
	try {
		if (person) {
			await context.addCookies(
				[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
			);
		}
		// No other site is asked for anything.
		await context.route(
			(url) => !["127.0.0.1", "localhost"].includes(url.hostname),
			(route) => route.fulfill({ body: "", contentType: "text/html" })
		);
		const page = await context.newPage();
		page.setDefaultTimeout(20_000);
		await steps(page, async (at, options) => {
			await page.goto(`${WEB}${at}`, { waitUntil: "load", ...options });
			await page.waitForTimeout(SETTLE_MS);
		});
		await page.waitForTimeout(SETTLE_MS);
	} finally {
		await context.close();
	}
}

const follow = (page) =>
	page
		.locator("main")
		.getByRole("button", { exact: true, name: "Follow" })
		.first()
		.click();

/** Six people come by, each from another place. */
async function everybodyVisits(browser, site) {
	const {
		"nia-sluice": nia,
		"odo-capstan": odo,
		"pell-mooring": pell,
	} = site.people;
	const post = `/posts/${site["insight-viewers"].post}`;
	const profile = "/people/mara-gauge";
	// From the home feed to the post, then to the profile, and follows.
	await visit(browser, { country: "SG", person: nia }, async (page, open) => {
		await open("/?sort=recent");
		await page.locator(`main [href^="${post}"]`).first().click();
		await page.waitForURL(`**${post}*`);
		await page.waitForTimeout(SETTLE_MS);
		await open(profile);
		await follow(page);
	});
	// Comes from the search page to the profile, and follows.
	await visit(browser, { country: "SG", person: odo }, async (page, open) => {
		await open("/search?q=gauge");
		await page.evaluate((at) => window.location.assign(at), profile);
		await page.waitForURL(`**${profile}*`);
		await page.waitForTimeout(SETTLE_MS);
		await follow(page);
	});
	// From the newsletter.
	await visit(browser, { country: "SG", person: pell }, (_, open) =>
		open(`${post}?utm_source=newsletter`)
	);
	// Two without an account, from a link on another site.
	for (const address of ["203.0.113.21", "203.0.113.22"]) {
		await visit(browser, { address, country: "MY" }, (_, open) =>
			open(post, { referer: "https://example.net/" })
		);
	}
	// One without an account opens the website of the profile.
	const alone = { address: "203.0.113.23", country: "DE" };
	await visit(browser, alone, async (page, open) => {
		await open(profile);
		await page.locator(`main a[href="${WEBSITE}"]`).first().click();
	});
}

const textOf = async (page) =>
	(await page.locator("main").innerText()).replace(/\s+/g, " ");

export const scenes = [
	{
		as: "mara-gauge",
		name: "six-viewers",
		play: async ({ context, open, page, shot, site }) => {
			if (!visited) {
				visited = true;
				await open("/insights");
				assert.match(await textOf(page), /shows from 5 viewers on/);
				await shot("1-before");
				await everybodyVisits(context.browser(), site);
			}
			await open("/insights");
			const text = await textOf(page);
			console.log(`insight-viewers: ${text.slice(0, 2500)}`);
			await shot("2-overview");
			for (const [name, at] of [
				["3-link-clicks", "Profile link clicks"],
				["4-viewers", "Viewers"],
				["5-followers", "Followers"],
			]) {
				await page
					.getByRole("heading", { exact: true, name: at })
					.first()
					.evaluate((node) => node.scrollIntoView({ block: "start" }));
				await shot(name);
			}
			assert.match(text, /example\.org\/? 1 click\b/);
			assert.match(text, /Viewers 6 /);
			assert.match(text, /Followers 2 \(33%\)/);
			assert.match(text, /Not followers 4 \(67%\)/);
			// Nobody reads that the one viewer from Germany is there.
			assert.match(
				text,
				/Top countries Singapore 3 \(50%\) Malaysia 2 \(33%\) Other countries 1 \(17%\)/
			);
			assert.ok(!text.includes("Germany"), "a country with one viewer");
			assert.match(text, /Most active times Most views come between/);
			assert.match(text, /Where views came from/);
			for (const place of [
				/feed/i,
				/search/i,
				/newsletter/i,
				/Other websites/,
			]) {
				assert.match(text.split("Where views came from")[1], place);
			}
			assert.match(text, /Total 2 Follows 2 Unfollows 0/);
		},
	},
];
