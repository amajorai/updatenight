// The sign-ups and the visitors we count (#724): the admin numbers on a real
// database, an analytics script that waits for a person, the steps of a
// sign-up, and thin component pages that stay out of search.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PASSWORD } from "./real-site.seed.mjs";
import { API, mongo } from "./real-site.stack.mjs";

// The API keeps the list of component pages for an hour: a new one reads ours.
export const alone = true;

const ANALYTICS = "data.amajor.ai";
/** No test address, so these accounts count as real ones. */
const MAIL = "people.localdomain";
const LIBRARY = "tallyworks-ui";
const FULL = "tally-button";
const THIN = "tally-note";
const WAIT_MS = 2000;
/** How long ago each account was made, and what it did since. */
const ACCOUNTS = [
	{ acted: true, confirmed: true, days: 0 },
	{ confirmed: true, days: 2 },
	{ days: 9 },
	{ acted: true, confirmed: true, days: 10 },
	{ confirmed: true, days: 12 },
	{ confirmed: true, days: 24 },
	{ acted: true, confirmed: true, days: 40 },
];
/** Of these, the ones of the last 30 days. */
const STEPS = { acted: 2, confirmed: 5, signedUp: 6 };

export function prepare() {
	mongo(`
		const now = Date.now();
		${JSON.stringify(ACCOUNTS)}.forEach(({ acted, confirmed, days }, nr) => {
			const at = new Date(now - days * 86400000);
			const { insertedId } = db.user.insertOne({
				name: "Tally Person " + nr, email: "tally-" + nr + "@${MAIL}",
				emailVerified: Boolean(confirmed), createdAt: at, updatedAt: at,
			});
			if (acted) {
				db.follows.insertOne({
					followerId: String(insertedId), targetKind: "tag",
					targetId: "tallyworks", createdAt: at,
				});
			}
		});
		const at = new Date(now - 40 * 86400000);
		const entry = {
			tagline: "Counts what people click", categories: ["UI Components"],
			tags: ["tallyworks"], pricing: "free", status: "published",
			homepageUrl: "https://tallyworks.example", source: { kind: "manual" },
			viewCount: 0, publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at,
		};
		const library = db.entries.insertOne({
			...entry, kind: "component-library", name: "Tallyworks UI",
			slug: "${LIBRARY}", description: "A made-up library of the test site.",
		}).insertedId;
		const component = (componentSlug, name, more) => ({
			...entry, kind: "component", name, componentSlug,
			componentLibrarySlug: "${LIBRARY}", parentLibraryId: library,
			slug: String(library) + "-" + componentSlug, ...more,
		});
		db.entries.insertMany([
			component("${FULL}", "Tally Button", {
				description: "A button that counts how often it was pressed and shows the number beside its label. It works with the keyboard, keeps its width while the number grows and says the new count to a screen reader.",
				installSnippet: "npx shadcn add tallyworks/tally-button",
				componentPreview: { type: "image", url: "https://tallyworks.example/tally-button.png" },
			}),
			component("${THIN}", "Tally Note", {
				description: "A small note.",
			}),
		]);
	`);
}

const robotsOf = (page) =>
	page.evaluate(
		() => document.querySelector('meta[name="robots"]')?.content ?? ""
	);

/** The names of the events that wait for the analytics script. */
const waitingEvents = () =>
	(window.plausible?.q ?? []).map((event) => event[0]);

export const scenes = [
	{
		as: "root",
		name: "numbers",
		play: async ({ open, page, shot }) => {
			await open("/admin/stats?days=30");
			const { signUps } = await page.evaluate(async () => {
				const answer = await fetch("/api/admin/stats?days=30");
				return await answer.json();
			});
			assert.deepEqual(signUps.steps, STEPS);
			assert.equal(signUps.total, ACCOUNTS.length);
			assert.equal(signUps.weeks.length, 8);
			assert.equal(
				signUps.weeks.reduce((sum, week) => sum + week.signUps, 0),
				ACCOUNTS.length
			);
			for (const title of ["From visitor to member", "Sign-ups per week"]) {
				const heading = page.getByRole("heading", { name: title });
				await heading.evaluate((element) =>
					element.scrollIntoView({ block: "start" })
				);
				await shot(title.toLowerCase().replaceAll(" ", "-"));
			}
			await page.getByText("7 real accounts in total").waitFor();
		},
	},
	{
		name: "search",
		play: async ({ open, page, shot }) => {
			const answer = await fetch(`${API}/api/sitemap.json?part=components`, {
				headers: { Connection: "close" },
			});
			const listed = await answer.text();
			assert.ok(listed.includes(`/libraries/${LIBRARY}/${FULL}`), "full page");
			assert.ok(!listed.includes(`/libraries/${LIBRARY}/${THIN}`), "thin page");

			await open(`/libraries/${LIBRARY}/${THIN}`);
			assert.equal(await robotsOf(page), "noindex, follow");
			await shot("thin-component");
			await open(`/libraries/${LIBRARY}/${FULL}`);
			assert.ok(!(await robotsOf(page)).includes("noindex"), "is indexed");
			await shot("full-component");
		},
	},
	{
		name: "visitor",
		play: async ({ open, page }) => {
			const asked = [];
			page.on("request", (request) => {
				if (new URL(request.url()).hostname === ANALYTICS) {
					asked.push(request.url());
				}
			});
			await open("/login");
			await page.waitForTimeout(WAIT_MS);
			assert.deepEqual(asked, [], "a page nobody touched is not counted");
			await page.mouse.move(40, 40);
			await page.mouse.move(80, 90);
			await page.waitForTimeout(WAIT_MS);
			assert.equal(asked.length, 1, "a person is counted");
		},
	},
	{
		name: "sign-up",
		play: async ({ open, page }) => {
			await open("/signup");
			assert.deepEqual(await page.evaluate(waitingEvents), []);
			const handle = `tally_${randomUUID().slice(0, 8)}`;
			await page.getByPlaceholder("Full name").fill("Tally Newcomer");
			await page.getByPlaceholder("yourhandle").fill(handle);
			await page.getByPlaceholder("Email").fill(`${handle}@example.com`);
			await page.getByPlaceholder("Password").fill(PASSWORD);
			assert.deepEqual(await page.evaluate(waitingEvents), ["Sign-up started"]);
			await page.getByRole("button", { name: "Create account" }).click();
			await page.waitForURL((url) => url.pathname !== "/signup");
			// The page after it may be a new load, with a list of its own.
			await page.waitForFunction(() =>
				(window.plausible?.q ?? []).some(
					(event) => event[0] === "Sign-up finished"
				)
			);
		},
	},
];
