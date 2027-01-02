// The job board of the real site, used the way people use it: searching and
// filtering, Back and Forward, open to work, and a team that posts, closes
// and reopens a job. With a picture of each state at every size and colour.
//
// real-site.browser.mjs starts the site and the browser and calls jobCases().

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { CARD } from "./phone-drawers.steps.mjs";
import { pickOption } from "./pick.mjs";
import {
	ABOUT,
	addDataTeam,
	boardAt,
	boardOf,
	filterButton,
	filterSays,
	listShows,
	pick,
	READY_MS,
	ready,
	search,
	settles,
	text,
} from "./real-site.jobs-parts.mjs";
import { lookAt } from "./real-site.look.mjs";
import { mongo, WEB } from "./real-site.stack.mjs";

const TIME = { timeout: 600_000 };
/** A drawer or a menu has stopped moving. */
const STILL_MS = 800;
const PAGE_SIZE = 20;
const API_JOB = "Engineer for the API";
const WEB_JOB = "Designer for the website";
const FIRST_DATA_JOB = "Data keeper 1";
const TEAM_TAB = "/org/lantern-works?tab=jobs";
const SKILL_REASON = /your skills include typescript/i;
const APPLY = /^Apply/;

/**
 * Registers the cases of the job board. `site` gives the running site, and
 * `windowFor` a browser window signed in as somebody or as nobody.
 */
export function jobCases({ out, site, views, windowFor }) {
	const [desktop, phone] = views;

	const shotAt = (view, name) =>
		path.join(out, `jobs-${view.name}`, `${name}.jpg`);
	async function shoot(page, view, name) {
		mkdirSync(path.join(out, `jobs-${view.name}`), { recursive: true });
		await page.waitForTimeout(STILL_MS);
		await page.screenshot({
			path: shotAt(view, name),
			quality: 60,
			type: "jpeg",
		});
	}

	async function inWindow(person, view, work) {
		const context = await windowFor(person, view);
		try {
			await work(await context.newPage(), context);
		} finally {
			await context.close();
		}
	}

	it("has two teams with jobs for the job board", TIME, async () => {
		await addDataTeam(site().people.root);
		assert.equal((await boardOf({ role: "data" })).length, PAGE_SIZE);
	});

	it("narrows the jobs with the search and each filter", TIME, () =>
		inWindow(null, desktop, async (page) => {
			await ready(page, "/jobs");
			await search(page, "Search jobs", "designer");
			await boardAt(page, { q: "designer" }, "search");
			await listShows(page, [WEB_JOB], "search");

			await ready(page, "/jobs");
			await search(page, "Place", "osaka");
			await listShows(page, [API_JOB, WEB_JOB], "place");

			await ready(page, "/jobs");
			await search(page, "Tool or language", "TypeScript");
			await listShows(page, [API_JOB, WEB_JOB, FIRST_DATA_JOB], "tool");

			await ready(page, "/jobs?location=osaka");
			await pick(page, desktop, "Role", "Design");
			await boardAt(page, { location: "osaka", role: "design" }, "role");
			await listShows(page, [WEB_JOB], "role");
			await pick(page, desktop, "Role", "Any role");
			await listShows(page, [API_JOB, WEB_JOB], "any role");
			await pick(page, desktop, "Where you work", "Remote");
			await boardAt(page, { location: "osaka", remote: "remote" }, "remote");
			await listShows(page, [API_JOB], "remote");

			// A search keeps the filters that are on, and nothing fits both.
			await page.waitForTimeout(READY_MS);
			await search(page, "Search jobs", "designer");
			await boardAt(
				page,
				{ location: "osaka", q: "designer", remote: "remote" },
				"search in a filtered list"
			);
			await page.getByText("No jobs fit these filters").waitFor();
			await page.waitForTimeout(READY_MS);
			await page.getByRole("link", { name: "Clear the filters" }).click();
			await boardAt(page, {}, "clear");
			await page.getByRole("heading", { name: "Open jobs" }).waitFor();

			// A tool on a card opens the jobs that ask for it.
			await ready(page, "/jobs?q=designer");
			await page
				.getByTestId("job-card")
				.getByRole("link", { exact: true, name: "typescript" })
				.click();
			await boardAt(page, { stack: "typescript" }, "tag");
			await listShows(page, [API_JOB, WEB_JOB, FIRST_DATA_JOB], "tag");
		})
	);

	it("opens the filters from the bottom on a phone and keeps them", TIME, () =>
		inWindow(null, phone, async (page) => {
			await ready(page, "/jobs");
			await filterButton(page, "Role").click();
			const drawer = page.getByRole("dialog", { exact: true, name: "Role" });
			await drawer.waitFor();
			await page.waitForTimeout(STILL_MS);
			const box = await drawer.locator(CARD).boundingBox();
			assert.ok(
				box.height <= phone.height / 2 + 1,
				`the drawer is ${box.height}px high`
			);
			assert.ok(
				box.y + box.height > phone.height - 40,
				`the drawer ends at ${box.y + box.height}px`
			);
			await page.goBack();
			await drawer.waitFor({ state: "hidden" });
			await boardAt(page, {}, "Back closes the drawer");

			await pick(page, phone, "Role", "Design");
			await boardAt(page, { role: "design" }, "role");
			await listShows(page, [WEB_JOB], "role");
			await page.waitForTimeout(STILL_MS);
			await pick(page, phone, "Where you work", "Hybrid");
			const both = { remote: "hybrid", role: "design" };
			await boardAt(page, both, "both filters");
			await page.waitForTimeout(STILL_MS);

			await page.goBack();
			await boardAt(page, { role: "design" }, "Back");
			await filterSays(page, "Role", "Design");
			await filterSays(page, "Where you work", "Remote or not");
			assert.equal(await page.getByRole("dialog").count(), 0);
			await page.goBack();
			await boardAt(page, {}, "Back twice");
			await filterSays(page, "Role", "Any role");
			await page.goForward();
			await boardAt(page, { role: "design" }, "Forward");
			await listShows(page, [WEB_JOB], "Forward");
			await page.goForward();
			await boardAt(page, both, "Forward twice");
			await page.reload({ waitUntil: "load" });
			await boardAt(page, both, "reload");
			await filterSays(page, "Role", "Design");
			await filterSays(page, "Where you work", "Hybrid");
			await listShows(page, [WEB_JOB], "reload");
		})
	);

	for (const view of [desktop, phone]) {
		it(`keeps the page of the list at ${view.name}`, TIME, () =>
			inWindow(null, view, async (page) => {
				const pages = page.getByRole("navigation", {
					exact: true,
					name: "Pages",
				});
				const second = { page: "2", role: "data" };
				const rest = ["Data keeper 21", "Data keeper 22"];
				await ready(page, "/jobs?role=data");
				await pages.getByText("Page 1 of 2").waitFor();
				await pages.getByRole("link", { name: "Older" }).click();
				await boardAt(page, second, "older");
				await listShows(page, rest, "older");

				await page.getByRole("link", { name: "Data keeper 21" }).click();
				await page.waitForURL(`${WEB}/jobs/made-up-data-21`);
				await page
					.getByRole("heading", { level: 1, name: "Data keeper 21" })
					.waitFor();
				await page.goBack();
				await boardAt(page, second, "Back from a job");
				await listShows(page, rest, "Back from a job");
				await page.reload({ waitUntil: "load" });
				await listShows(page, rest, "reload");
				await page.goBack();
				await boardAt(page, { role: "data" }, "Back to the first page");
				await page.goForward();
				await boardAt(page, second, "Forward");
				await page.waitForTimeout(READY_MS);

				// Another filter starts at the first page again.
				await pick(page, view, "Where you work", "On site");
				await boardAt(page, { remote: "onsite", role: "data" }, "new filter");
				await pages.getByText("Page 1 of 2").waitFor();

				await ready(page, "/jobs?role=data&page=9");
				await page.getByText("Nothing on this page").waitFor();
				await page.getByRole("link", { name: "Go to the first page" }).click();
				await boardAt(page, { role: "data" }, "first page");
			})
		);

		it(`turns open to work on and off at ${view.name}`, TIME, () =>
			inWindow(site().people.bo, view, async (page) => {
				const toggle = page.getByRole("switch", { name: "Open to work" });
				const panel = page.getByRole("dialog", { name: "Side panel" });
				const matches = page.getByRole("heading", { name: "Matches for you" });
				/** Flips the switch, which a phone keeps in the side panel. */
				const flip = async (want) => {
					const onPhone = view.width < 500;
					if (onPhone) {
						await page.getByRole("button", { name: "Open side panel" }).click();
						await panel.waitFor();
						await page.waitForTimeout(STILL_MS);
					}
					await toggle.click();
					await settles(
						page,
						() => toggle.getAttribute("aria-checked"),
						String(want),
						"the switch"
					);
					await settles(
						page,
						async () =>
							(await site().people.bo.call("GET", "/jobs/matches")).openToWork,
						want,
						"open to work"
					);
					if (onPhone) {
						await page.keyboard.press("Escape");
						await panel.waitFor({ state: "hidden" });
					}
				};

				await ready(page, "/jobs");
				assert.equal(await matches.count(), 0);
				await flip(true);
				await matches.waitFor();
				const cards = page.locator('section[aria-labelledby="job-matches"]');
				await cards.getByText(SKILL_REASON).first().waitFor();
				await shoot(page, view, "matches");
				await page.reload({ waitUntil: "load" });
				await matches.waitFor();
				await ready(page, `/jobs/${site().job}`);
				await page.getByTestId("job-match").waitFor();

				await ready(page, "/jobs");
				await flip(false);
				await matches.waitFor({ state: "hidden" });
				await page.reload({ waitUntil: "load" });
				await page.getByRole("heading", { name: "Open jobs" }).waitFor();
				assert.equal(await matches.count(), 0, "the matches came back");
			})
		);
	}

	it("matches nobody with a job of their own team", TIME, async () => {
		const { ada } = site().people;
		const { matches, openToWork } = await ada.call("GET", "/jobs/matches");
		assert.equal(openToWork, true);
		// Both of her team's jobs ask for what she knows; so does another team's.
		assert.deepEqual(
			matches.map(({ job }) => job.title),
			[FIRST_DATA_JOB]
		);
		const own = await ada.call("GET", `/jobs/${site().job}`);
		assert.equal(own.canEdit, true);
		assert.equal(own.match, null);
		await inWindow(ada, desktop, async (page) => {
			await ready(page, "/jobs");
			const cards = page.locator('section[aria-labelledby="job-matches"]');
			assert.deepEqual(await cards.locator("h3").allInnerTexts(), [
				FIRST_DATA_JOB,
			]);
		});
	});

	it("asks for a profile before open to work", TIME, async () => {
		const { blank, bo } = site().people;
		const on = { openToWork: true };
		const refused = await blank.call("PUT", "/jobs/open-to-work", on, [409]);
		assert.equal(refused?.hasProfile, false);
		await inWindow(blank, desktop, async (page) => {
			await ready(page, "/jobs");
			const link = page.getByRole("link", {
				name: "Create your profile first",
			});
			assert.equal(await link.getAttribute("href"), "/portfolio?sheet=edit");
			assert.equal(await page.getByRole("switch").count(), 0);
		});
		// The profile went away while the page was open: the switch goes back,
		// says why and opens the editor.
		const bos = `{ handle: ${text(bo.handle)} }`;
		await inWindow(bo, desktop, async (page) => {
			await ready(page, "/jobs");
			mongo(
				`db.builderprofiles.updateOne(${bos}, { $rename: { userId: "awayId" } })`
			);
			try {
				const why = page.getByText("Make your builder profile first").first();
				await Promise.all([
					why.waitFor(),
					page.getByRole("switch", { name: "Open to work" }).click(),
				]);
				await page.getByRole("dialog").first().waitFor();
			} finally {
				mongo(
					`db.builderprofiles.updateOne(${bos}, { $rename: { awayId: "userId" } })`
				);
			}
		});
	});

	for (const view of [desktop, phone]) {
		it(`posts, edits, closes and reopens a job at ${view.name}`, TIME, () =>
			inWindow(site().people.ada, view, async (page) => {
				const title = `Writer of the manual ${view.width}`;
				const row = page.getByTestId("team-job").filter({ hasText: title });
				const act = (name) => row.getByRole("button", { exact: true, name });
				await ready(page, TEAM_TAB);
				await page.getByRole("button", { name: "Post a job" }).click();
				const form = page.getByRole("dialog", { name: "Post a job" });
				const field = (label) => form.getByLabel(label, { exact: true });
				await form.getByRole("button", { name: "Post job" }).click();
				await form.getByText("Add a job title.").waitFor();
				await field("Job title").fill(title);
				await pickOption(field("Role"), "marketing");
				await pickOption(field("Where they work"), "remote");
				await field("Place (optional)").fill("Osaka");
				await field("Tools and languages").fill("Markdown, TypeScript");
				await field("About the job").fill(ABOUT);
				await field("Link to apply").fill("https://example.com/apply");
				await form.getByRole("button", { name: "Post job" }).click();
				await page.getByText("Job posted").waitFor();
				await row.getByText("Open", { exact: true }).waitFor();
				const jobPage = await row.getByRole("link").getAttribute("href");
				assert.deepEqual(await boardOf({ q: title }), [title]);

				await act("Edit").click();
				const edit = page.getByRole("dialog", { name: "Edit job" });
				await edit.getByLabel("Job title").fill(`${title}, edited`);
				await edit.getByRole("button", { name: "Save changes" }).click();
				await page.getByText("Job saved").waitFor();
				assert.deepEqual(await boardOf({ q: title }), [`${title}, edited`]);

				await act("Close").click();
				await page.getByText("Job closed").waitFor();
				await row.getByText("Closed", { exact: true }).waitFor();
				assert.deepEqual(await boardOf({ q: title }), []);
				await inWindow(null, view, async (other) => {
					await ready(other, jobPage);
					await other.getByTestId("job-closed").waitFor();
				});

				await act("Reopen").click();
				await page.getByText("Job is open again").waitFor();
				assert.deepEqual(await boardOf({ q: title }), [`${title}, edited`]);

				await act("Delete").click();
				await page
					.getByRole("alertdialog")
					.getByRole("button", { name: "Delete job" })
					.click();
				await row.waitFor({ state: "detached" });
				assert.deepEqual(await boardOf({ q: title }), []);
			})
		);
	}

	it("explains a closed job and one that ran out", TIME, async () => {
		for (const [slug, why] of [
			["made-up-closed", "is not taking applications here now"],
			["made-up-ended", "It was listed until"],
		]) {
			// A window each: the board may still be opening when the next job does.
			await inWindow(null, desktop, async (page) => {
				await ready(page, `/jobs/${slug}`);
				const note = page.getByTestId("job-closed");
				await note.getByText(why).waitFor();
				const apply = page.getByRole("link", { name: APPLY });
				assert.equal(await apply.count(), 0, `${slug} still takes people`);
				await note.getByRole("link", { name: "See open" }).click();
				await boardAt(page, { role: "data" }, slug);
			});
		}
	});

	it("shows the job board well at every size and colour", TIME, async () => {
		const { ada, cy } = site().people;
		const org = await cy.call("POST", "/auth/organization/create", {
			name: "Quiet Pier",
			slug: "quiet-pier",
		});
		const job = {
			applyUrl: "https://example.net/apply",
			description: ABOUT,
			remote: "remote",
			role: "data",
			title: "Not yet",
		};
		const posted = `/organizations/${org.id}/jobs`;
		const refused = await cy.call("POST", posted, job, [403]);
		assert.equal(refused?.code, "verify_domain");

		const problems = [];
		for (const view of views) {
			const look = async (context, address, name) => {
				const shot = shotAt(view, name);
				const seen = await lookAt(context, address, { links: new Map(), shot });
				problems.push(
					...seen.problems.map((one) => `${view.name} ${address}: ${one}`)
				);
			};
			await inWindow(null, view, async (page, context) => {
				await look(context, "/jobs?q=zebra", "no-results");
				await look(context, "/jobs/made-up-closed", "closed");
				await ready(page, "/jobs?stack=typescript");
				await shoot(page, view, "board");
				const fills = await page
					.locator('[data-testid="job-card"]:visible')
					.first()
					.evaluate((card) => {
						const tag = card.querySelector('a[href*="stack="]');
						return [card, tag].map(
							(one) => getComputedStyle(one).backgroundColor
						);
					});
				assert.notEqual(
					fills[0],
					fills[1],
					`${view.name}: a tag without a fill`
				);
				await filterButton(page, "Role").click();
				await shoot(page, view, "filter");
			});
			await inWindow(ada, view, async (page, context) => {
				await look(context, "/jobs?view=matches", "all-matches");
				await look(context, TEAM_TAB, "team");
				await ready(page, TEAM_TAB);
				await page.getByRole("button", { name: "Post a job" }).click();
				await shoot(page, view, "form");
			});
			await inWindow(cy, view, async (page, context) => {
				await look(context, "/org/quiet-pier?tab=jobs", "verify-first");
				await ready(page, "/org/quiet-pier?tab=jobs");
				const prompt = page.getByTestId("jobs-verify-domain");
				const link = prompt.getByRole("link", { name: "Verify a domain" });
				assert.equal(
					await link.getAttribute("href"),
					"/org/quiet-pier?tab=domains"
				);
				const post = page.getByRole("button", { name: "Post a job" });
				assert.equal(await post.count(), 0);
			});
		}
		assert.deepEqual(problems, []);
	});
}
