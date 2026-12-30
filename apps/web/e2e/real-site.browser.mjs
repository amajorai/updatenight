// Opens every page of the real site (real-site.stack.mjs) as a visitor, a
// member, a brand new member and an admin, on a desktop in light and on a
// phone in dark, and fails on what a person would see as broken: an error
// page, a script error, a failed request, a page wider than the screen, a
// broken picture or a link to nowhere. Then it turns the optional features off
// and checks that nothing of them is left.
//
// Run on a free GitHub runner: the "site" part of .github/workflows/try.yml.
// Pictures go to REAL_SITE_OUT. It never talks to updatenight.com.

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium, webkit } from "playwright";
import { jobCases } from "./real-site.jobs.mjs";
import { checkLinks, lookAt } from "./real-site.look.mjs";
import { mapCases } from "./real-site.map.mjs";
import { addresses } from "./real-site.pages.mjs";
import { seed, seedProblems } from "./real-site.seed.mjs";
import {
	API,
	errorLines,
	REPO,
	startApi,
	startStack,
	stopApi,
	stopStack,
	WEB,
} from "./real-site.stack.mjs";

const ENGINE = process.env.WEB_E2E_BROWSER === "webkit" ? "webkit" : "chromium";
const OUT = process.env.REAL_SITE_OUT ?? path.join(REPO, "screenshots/site");
const AT_ONCE = 4;
const VIEWS = [
	{ colorScheme: "light", height: 900, name: "1440-light", width: 1440 },
	{ colorScheme: "dark", height: 844, name: "390-dark", width: 390 },
	// The other two only for pictures of the newest pages.
	{
		colorScheme: "dark",
		height: 900,
		name: "1440-dark",
		newest: true,
		width: 1440,
	},
	{
		colorScheme: "light",
		height: 844,
		name: "390-light",
		newest: true,
		width: 390,
	},
];
const NEWEST =
	/^\/(messages|articles|launches|jobs|map|ai|insights|security|org)(\/|$)/;
/** The pages that are about the person who opens them. */
const OWN =
	/^\/(messages(\/requests)?|articles\/(new|drafts)|launches(\/new)?|insights|library|portfolio\/stats|account|onboarding|settings\/organizations|stacks\/yours|map|jobs|ai)?$/;
const ON = {
	DIRECT_MESSAGES_ENABLED: "true",
	NEWSLETTER_PUBLIC_ENABLED: "true",
	POST_PHOTOS_ENABLED: "true",
	PROJECT_DOMAINS_ENABLED: "true",
	USAGE_SYNC_ENABLED: "true",
};
const OFF = { DIRECT_MESSAGES_ENABLED: "false", POST_PHOTOS_ENABLED: "false" };

let browser;
let site;
let map;
const links = new Map();
const report = { pages: [] };

/** A browser window signed in as `person`, or as nobody. */
async function windowFor(person, view) {
	const context = await browser.newContext({
		colorScheme: view.colorScheme,
		hasTouch: view.width < 500,
		reducedMotion: "reduce",
		viewport: { height: view.height, width: view.width },
	});
	// The site is dark unless a person chose light; it does not ask the browser.
	await context.addInitScript((theme) => {
		// A mail preview is a closed frame without storage.
		if (window === window.top) {
			localStorage.setItem("theme", theme);
		}
	}, view.colorScheme);
	if (person) {
		await context.addCookies(
			[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
		);
	}
	// Only this machine: a made-up story must not make a real request.
	await context.route(
		(url) => url.hostname !== "localhost",
		(route) => route.abort()
	);
	return context;
}

/** Opens `open` in `who`'s windows, a few at once, and returns the problems. */
async function openAll(who, person, open, views) {
	const problems = [];
	for (const view of views) {
		const context = await windowFor(person, view);
		const queue = open.filter(
			({ pattern }) => !view.newest || NEWEST.test(pattern)
		);
		const worker = async () => {
			for (let next = queue.shift(); next; next = queue.shift()) {
				const seen = await lookAt(context, next.path, {
					links,
					shot: path.join(
						OUT,
						`${who}-${view.name}`,
						`${next.path.slice(1).replaceAll("/", "_").slice(0, 80) || "home"}.jpg`
					),
				});
				report.pages.push({ ...seen, path: next.path, view: view.name, who });
				problems.push(
					...seen.problems.map(
						(problem) => `${who} ${view.name} ${next.path}: ${problem}`
					)
				);
			}
		};
		await Promise.all(Array.from({ length: AT_ONCE }, worker));
		await context.close();
	}
	return problems;
}

const none = (problems) =>
	assert.equal(problems.length, 0, `\n${[...new Set(problems)].join("\n")}\n`);
const TIME = { timeout: 600_000 };

describe(`the real site in ${ENGINE}`, () => {
	before(async () => {
		mkdirSync(OUT, { recursive: true });
		site = await startStack({ seed, switches: ON });
		map = addresses(site);
		console.log("catalog", JSON.stringify(map.catalog));
		browser = await (ENGINE === "webkit" ? webkit : chromium).launch();
	}, TIME);

	after(async () => {
		await browser?.close();
		stopStack();
		writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report));
	});

	it("takes every write of the made-up people", () => none(seedProblems));

	it("has an example for every kind of page", () => none(map.missing));

	it("shows every page to a visitor", TIME, async () => {
		const open = map.open.filter(({ path: at }) => !at.startsWith("/admin"));
		none(await openAll("visitor", null, open, VIEWS.slice(0, 2)));
	});

	it("shows every page to a member", TIME, async () => {
		const open = map.open.filter(({ path: at }) => !at.startsWith("/admin"));
		none(await openAll("member", site.people.ada, open, VIEWS));
	});

	it(
		"shows a brand new member pages that make sense when empty",
		TIME,
		async () => {
			const open = map.open.filter(({ path: at }) => OWN.test(at));
			none(
				await openAll("new-member", site.people.blank, open, VIEWS.slice(0, 2))
			);
		}
	);

	it("shows every admin page to an admin", TIME, async () => {
		const open = map.open.filter(({ path: at }) => at.startsWith("/admin"));
		none(await openAll("admin", site.people.root, open, VIEWS.slice(0, 2)));
	});

	it("has no link to nowhere", TIME, async () => {
		none(await checkLinks(links, site.people.ada));
	});

	it("writes no error in the server logs", () => none(errorLines()));

	it("shows nothing of an account after it signed out", TIME, async () => {
		const context = await windowFor(site.people.bo, VIEWS[0]);
		const page = await context.newPage();
		const talk = page.getByText("of a made-up talk about logs");
		await page.goto(`${WEB}/messages/${site.conversation}`);
		await talk.first().waitFor();
		await page.getByRole("button", { name: "Account menu" }).first().click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.waitForURL(`${WEB}/`);
		await page.goBack({ waitUntil: "load" });
		await page.waitForTimeout(2000);
		assert.equal(await talk.count(), 0, "Back still shows the messages");
		await context.close();
		// The cases after this one need the account signed in.
		await site.people.bo.signIn();
	});

	it("shows the site in light and in dark", TIME, async () => {
		for (const view of VIEWS.slice(0, 2)) {
			const context = await windowFor(null, view);
			const page = await context.newPage();
			await page.goto(`${WEB}/map`, { waitUntil: "load" });
			await page.locator(`html.${view.colorScheme}`).waitFor();
			await context.close();
		}
	});

	it("opens a person's card with the keyboard alone", TIME, async () => {
		const context = await windowFor(site.people.bo, VIEWS[0]);
		const page = await context.newPage();
		await page.goto(`${WEB}/?sort=recent`, { waitUntil: "load" });
		await page.waitForTimeout(2000);
		// Arrive with real keys: focus() alone does not count as the keyboard.
		await page.locator('[data-hover-card="person"]').first().focus();
		await page.keyboard.press("Shift+Tab");
		await page.keyboard.press("Tab");
		await page.locator('[data-slot="hover-card-content"]').waitFor();
		assert.equal(
			await page.evaluate(() =>
				document.activeElement?.getAttribute("data-hover-card")
			),
			"person"
		);
		await context.close();
	});

	it("does not open a closed sheet again on Back", TIME, async () => {
		const context = await windowFor(site.people.ada, VIEWS[1]);
		const page = await context.newPage();
		await page.goto(`${WEB}/directory`, { waitUntil: "load" });
		await page.goto(`${WEB}/portfolio?sheet=edit`, { waitUntil: "load" });
		const sheet = page.getByRole("dialog", { name: "Edit profile" });
		await sheet.waitFor();
		await page.waitForTimeout(1000);
		await page.keyboard.press("Escape");
		await sheet.waitFor({ state: "hidden" });
		await page.goBack({ waitUntil: "load" });
		await page.waitForTimeout(2000);
		assert.equal(await sheet.count(), 0, "Back opened the sheet again");
		assert.equal(new URL(page.url()).pathname, "/directory");
		await context.close();
	});

	it("shows the chosen tab before its scripts have loaded", TIME, async () => {
		const context = await windowFor(null, VIEWS[0]);
		await context.route("**/_next/static/**/*.js*", (route) => route.abort());
		const page = await context.newPage();
		await page.goto(`${WEB}/?sort=recent`, { waitUntil: "load" });
		const tab = page
			.getByRole("navigation", { name: "Sort the feed" })
			.locator('[aria-current="page"]');
		await tab.waitFor();
		const [behind, words, pill] = await tab.evaluate((chosen) => [
			getComputedStyle(chosen).backgroundColor,
			getComputedStyle(chosen).color,
			getComputedStyle(chosen.parentElement.querySelector(".un-tabs-pill"))
				.opacity,
		]);
		assert.equal(pill, "0", "the scripts ran, so this test proves nothing");
		assert.notEqual(behind, "rgba(0, 0, 0, 0)", "nothing behind the words");
		assert.notEqual(behind, words, "the words have the colour behind them");
		await context.close();
	});

	it("opens the chat from the AI chat link", TIME, async () => {
		const context = await windowFor(site.people.ada, VIEWS[1]);
		const page = await context.newPage();
		await page.goto(`${WEB}/ai`, { waitUntil: "load" });
		const chat = page.getByRole("dialog", { name: "Ask Update Night" });
		await chat.getByPlaceholder("Ask Update Night").waitFor();
		// An open chat on a phone hides the page behind it from screen readers.
		await page
			.getByRole("navigation", { includeHidden: true, name: "Sort the feed" })
			.waitFor({ state: "attached" });
		await context.close();
	});

	it("covers no Send button on a phone", TIME, async () => {
		const context = await windowFor(site.people.ada, VIEWS[1]);
		const page = await context.newPage();
		// Whether a finger in the middle and on each side meets the button itself.
		const free = (button) => {
			const { height, left, top, width } = button.getBoundingClientRect();
			return [
				[0.5, 0.5],
				[0.5, 0.05],
				[0.5, 0.95],
				[0.05, 0.5],
				[0.95, 0.5],
			].every(([x, y]) =>
				button.contains(
					document.elementFromPoint(left + width * x, top + height * y)
				)
			);
		};
		await page.goto(`${WEB}/messages/${site.conversation}`, {
			waitUntil: "load",
		});
		await page.getByRole("button", { name: "Ask Update Night" }).waitFor();
		await page.waitForTimeout(2000);
		const send = page.getByRole("button", { exact: true, name: "Send" });
		assert.ok(await send.evaluate(free), "something covers Send");
		await context.close();
	});

	it("keeps a message written without a connection", TIME, async () => {
		const context = await windowFor(site.people.ada, VIEWS[0]);
		const page = await context.newPage();
		await page.goto(`${WEB}/messages/${site.conversation}`);
		const words = "Written on a train without a connection";
		const field = page.getByPlaceholder("Write a message");
		await field.waitFor();
		await page.waitForTimeout(2000);
		await context.setOffline(true);
		await field.fill(words);
		await page.getByRole("button", { exact: true, name: "Send" }).click();
		const again = page.getByRole("button", { name: "Try again" });
		await again.waitFor();
		await context.setOffline(false);
		await again.click();
		await again.waitFor({ state: "hidden" });
		await page.reload({ waitUntil: "load" });
		const sent = page.getByRole("main").getByText(words, { exact: true });
		await sent.first().waitFor();
		assert.equal(await sent.count(), 1, "the message is there twice");
		await context.close();
	});

	mapCases({ out: OUT, people: () => site.people, views: VIEWS, windowFor });
	jobCases({ out: OUT, site: () => site, views: VIEWS, windowFor });

	it("hides messages when they are off", TIME, async () => {
		await stopApi();
		await startApi(OFF);
		const answer = await fetch(`${API}/api/messages/unread`);
		assert.equal(answer.status, 404);
		const context = await windowFor(site.people.ada, VIEWS[0]);
		const page = await context.newPage();
		// The website keeps the API's answer for a minute.
		const end = Date.now() + 90_000;
		while (Date.now() < end) {
			const opened = await page.goto(`${WEB}/messages`);
			if (opened.status() === 404) {
				break;
			}
			await page.waitForTimeout(3000);
		}
		for (const at of ["/messages", "/messages/requests"]) {
			const opened = await page.goto(`${WEB}${at}`);
			assert.equal(opened.status(), 404, `${at} is still there`);
		}
		for (const at of ["/", "/people/bo-harbour"]) {
			await page.goto(`${WEB}${at}`, { waitUntil: "load" });
			await page.waitForTimeout(2000);
			assert.equal(
				await page.locator('a[href^="/messages"]').count(),
				0,
				`${at} still links to messages`
			);
		}
		await context.close();
	});
});
