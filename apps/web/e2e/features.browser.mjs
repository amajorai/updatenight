// Uses the newest features of the real site (real-site.stack.mjs) the way a
// person does, at 1440 and 390 px, in light and in dark, and fails on what
// they would see as broken. Each feature is one file,
// feature-<name>.scenes.mjs, that exports `scenes` (and `switches`,
// environment variables it needs, and `prepare`, which adds data only for it).
// A scene opens a page, does something and takes pictures.
// real-site.browser.mjs opens every page; this opens what is behind a button.
// It never talks to another site (outside.mjs).
// FEATURES="launches,media" plays only those, FEATURES_PART="1 of 3" every third.
// The features play at the same time on one site. One that cannot have others
// beside it, because its switches or its clean-up change what they see,
// exports `alone = true`: it plays at the end, with its switches only then.

import assert from "node:assert/strict";
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium, webkit } from "playwright";
import { isHere, outsideRoute, startOutside, stopOutside } from "./outside.mjs";
import { findFaults, listen } from "./real-site.look.mjs";
import { seed, seedProblems } from "./real-site.seed.mjs";
import {
	errorLines,
	mongo,
	output,
	REPO,
	startApi,
	startStack,
	stopApi,
	stopStack,
	WEB,
} from "./real-site.stack.mjs";

const ENGINE = process.env.WEB_E2E_BROWSER === "webkit" ? "webkit" : "chromium";
const OUT = process.env.REAL_SITE_OUT ?? path.join(REPO, "screenshots/site");
const SCENES_FILE = /^feature-(.+)\.scenes\.mjs$/;
// The scenes share one address, so the ones that show failures use up its
// error reports. The failure that was not reported is still a problem here.
const REPORTS_FULL = "/api/client-errors answered 429";
const ONLY = process.env.FEATURES?.match(/[\w-]+/g);
const [PART, PARTS] = (process.env.FEATURES_PART?.match(/\d+/g) ?? [1, 1]).map(
	Number
);
/** The longest take ten minutes when others play beside them. */
const FEATURE_MS = 1_200_000;
const SETTLE_MS = 700;
const VIEWS = [
	{ colorScheme: "light", height: 900, name: "1440-light", width: 1440 },
	{ colorScheme: "dark", height: 900, name: "1440-dark", width: 1440 },
	{ colorScheme: "light", height: 844, name: "390-light", width: 390 },
	{ colorScheme: "dark", height: 844, name: "390-dark", width: 390 },
];
const ON = {
	DIRECT_MESSAGES_ENABLED: "true",
	OUTSIDE: "true",
	POST_PHOTOS_ENABLED: "true",
	PROJECT_DOMAINS_ENABLED: "true",
	RESUME_IMPORT_ENABLED: "true",
	SOCIAL_LINKS_ENABLED: "true",
	SOCIAL_LINKS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
	USAGE_SYNC_ENABLED: "true",
};

const all = [];
for (const file of readdirSync(import.meta.dirname).sort()) {
	const name = file.match(SCENES_FILE)?.[1];
	if (name && (ONLY?.includes(name) ?? true)) {
		all.push({ name, ...(await import(`./${file}`)) });
	}
}

// The lone ones are dealt out first, so that every part gets some of them.
const features = [
	...all.filter(({ alone }) => alone),
	...all.filter(({ alone }) => !alone),
].filter((_, index) => index % PARTS === PART - 1);
const together = features.filter(({ alone }) => !alone);
const lone = features.filter(({ alone }) => alone);

for (const feature of together) {
	Object.assign(ON, feature.switches);
}
const webSwitches = { ...ON };
for (const feature of lone) {
	Object.assign(webSwitches, feature.switches);
}

assert.ok(features.length > 0, `no feature is called ${ONLY}`);

let browser;
let site;

/**
 * Plays one scene in one view. The scene gets:
 *   page, context, view, site   site is what the seed made (people, ids)
 *   open(address)               goes there and waits for it to settle
 *   shot(name, options)         a picture, and a look for what is broken
 *   stamp                       words that differ in every view and scene
 */
async function play(feature, scene, view) {
	const context = await browser.newContext({
		colorScheme: view.colorScheme,
		hasTouch: view.width < 500,
		reducedMotion: "reduce",
		viewport: { height: view.height, width: view.width },
		...scene.context,
	});
	const person = scene.as ? site.people[scene.as] : null;
	if (person) {
		await context.addCookies(
			[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
		);
	}
	// The site is dark until somebody chooses, whatever the device says.
	await context.addInitScript((theme) => {
		// A mail preview is a closed frame without storage.
		if (window === window.top) {
			localStorage.setItem("theme", theme);
		}
	}, view.colorScheme);
	// A `blob:` address has no host: WebKit would ask for it outside.
	await context.route(
		(url) => url.protocol !== "blob:" && !isHere(url.hostname),
		outsideRoute
	);
	const page = await context.newPage();
	page.setDefaultTimeout(15_000);
	const problems = listen(page);
	const folder = path.join(OUT, feature.name, view.name);
	mkdirSync(folder, { recursive: true });
	const save = (name, options) =>
		page.screenshot({
			path: path.join(folder, `${name}.jpg`),
			quality: 60,
			type: "jpeg",
			...options,
		});
	try {
		await scene.play({
			context,
			open: async (address) => {
				const go = () => page.goto(`${WEB}${address}`, { waitUntil: "load" });
				// WebKit drops what the page before still loaded, and the router
				// then loads that page again, once, in place of the new one.
				await go().catch((error) => {
					if (!String(error).includes("interrupted by another navigation")) {
						throw error;
					}
					return go();
				});
				await page.waitForTimeout(SETTLE_MS);
			},
			page,
			shot: async (name, options) => {
				await page.waitForTimeout(SETTLE_MS);
				await save(name, options);
				await findFaults(page, problems, new URL(page.url()).pathname);
			},
			site,
			stamp: `${scene.name} ${view.name}`,
			view,
		});
	} catch (error) {
		await save(`${scene.name}-stopped`).catch(() => null);
		problems.add(`stopped: ${String(error.stack ?? error).slice(0, 900)}`);
	} finally {
		await context.close();
	}
	const expected = [REPORTS_FULL, ...(scene.expected ?? [])];
	return [...problems].filter(
		(problem) => !expected.some((words) => problem.includes(words))
	);
}

async function playAll(feature) {
	const problems = [];
	// One view after the other: a scene changes what the next one sees.
	for (const view of VIEWS) {
		// One hour of writing holds one view, not four.
		mongo("db.public_write_budgets.deleteMany({})");
		for (const scene of feature.scenes) {
			const found = await play(feature, scene, view);
			problems.push(
				...found.map((one) => `${view.name} ${scene.name}: ${one}`)
			);
		}
	}
	assert.equal(problems.length, 0, `\n${problems.join("\n")}\n`);
}

describe(`the newest features in ${ENGINE}`, { concurrency: 1 }, () => {
	before(
		async () => {
			await startOutside();
			site = await startStack({
				seed,
				switches: ON,
				webSwitches,
			}).catch((error) => {
				// Why it stopped is in what the API printed last.
				console.log(output.api.slice(-60).join("\n"));
				throw error;
			});
			assert.deepEqual(seedProblems, []);
			for (const feature of features) {
				// More made-up data, only for this feature.
				site[feature.name] = await feature.prepare?.(site);
			}
			browser = await (ENGINE === "webkit" ? webkit : chromium).launch();
		},
		{ timeout: 600_000 }
	);

	after(async () => {
		// What the servers complained about, to read next to what went wrong.
		console.log(["Server errors:", ...errorLines()].join("\n"));
		await browser?.close();
		stopStack();
		stopOutside();
	});

	describe("beside each other", { concurrency: 6 }, () => {
		for (const feature of together) {
			it(feature.name, { timeout: FEATURE_MS }, () => playAll(feature));
		}
	});

	describe("alone", { concurrency: 1 }, () => {
		for (const feature of lone) {
			it(feature.name, { timeout: FEATURE_MS }, async () => {
				await stopApi();
				await startApi({ ...ON, ...feature.switches });
				await playAll(feature);
			});
		}
	});
});
