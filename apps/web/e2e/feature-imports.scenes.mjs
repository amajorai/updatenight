// The profile import (#170): the last onboarding step, the import sheet of
// the own profile with GitHub, links and a resume, and the like and the reply
// on a news story. GitHub and the websites are in feature-imports.outside.mjs.

import assert from "node:assert/strict";
import {
	kinds,
	RESUME,
	resumePdf,
	TOO_LARGE,
} from "./feature-imports.files.mjs";
import { GITHUB_ID } from "./feature-imports.outside.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const DONE = "Done. Pick what to keep below.";
const SHEET = { name: "Fill your profile" };
const FOCUS_MS = 300;
const EMPTY = { bio: "", headline: "", skills: [] };

/** Nothing imported yet: no profile, no projects, no used up hour. */
function clear(person) {
	const handle = JSON.stringify(person.handle);
	mongo(`
		db.builderprofiles.deleteMany({ handle: ${handle} });
		db.showcaseprojects.deleteMany({ ownerHandle: ${handle} });
		db.public_write_budgets.deleteMany({
			_id: /^community-(import|project):/,
		});
	`);
}

async function startOver(person, profile) {
	clear(person);
	await person.profile(profile);
}

const saved = async (person) =>
	(await person.call("GET", "/community/profile/self")).profile;

const projectsOf = (person) =>
	mongoJson(
		`JSON.stringify(db.showcaseprojects.find({ ownerHandle: ${JSON.stringify(person.handle)} }).toArray().map((one) => one.title).sort())`
	);

export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const people = {
		gil: new Person("Gil Night", "gil-night"),
		linker: new Person("Lena Links", "lena-links"),
		nina: new Person("Nina Newcomer", "nina-newcomer"),
	};
	for (const person of Object.values(people)) {
		await person.join();
	}
	Object.assign(site.people, people);
	// Gil signs in with GitHub too.
	mongo(`
		const user = db.user.findOne({ email: "gil-night@example.com" });
		const own = db.account.find().toArray()
			.find((one) => String(one.userId) === String(user._id));
		db.account.insertOne({
			accountId: "${GITHUB_ID}",
			createdAt: new Date(),
			providerId: "github",
			updatedAt: new Date(),
			userId: own.userId,
		});
	`);
	return {
		story: mongoJson(
			"JSON.stringify(String(db.news.findOne({ title: /^Made-up story 7:/ })._id))"
		),
	};
}

/** Goes through the tiles to the step that fills the profile. */
async function toImportStep(page, button) {
	const title = page.getByRole("heading", { level: 1 });
	for (let step = 0; step < 4; step += 1) {
		if ((await title.textContent()) === "Fill in your profile") {
			return;
		}
		await page.getByRole("button", { exact: true, name: button }).click();
		await page.waitForTimeout(300);
	}
	assert.equal(await title.textContent(), "Fill in your profile");
}

/** Opens the import sheet of the own page and returns it. */
async function openSheet(open, page) {
	await open("/profile?sheet=import");
	const sheet = page.getByRole("dialog", SHEET);
	await sheet.getByRole("region", { name: "GitHub" }).waitFor();
	return sheet;
}

async function readGithub(sheet, name, says) {
	const github = sheet.getByRole("region", { name: "GitHub" });
	const username = github.getByLabel("GitHub username");
	// A sheet that just opened or changed may still move the focus once: text
	// typed within that moment, faster than anyone does, lands nowhere.
	await username.click();
	await github.page().waitForTimeout(FOCUS_MS);
	await username.fill(name);
	assert.equal(await username.inputValue(), name, "the typed name is lost");
	await username.press("Enter");
	await github.getByText(says).waitFor();
	await github.getByText(says).scrollIntoViewIfNeeded();
}

async function readLinks(sheet, text, says) {
	const links = sheet.getByRole("region", { name: "Links" });
	await links.getByLabel("Links to your site or work").fill(text);
	await links.getByRole("button", { name: "Read links" }).click();
	await links.getByText(says).waitFor();
	await links.getByText(says).scrollIntoViewIfNeeded();
}

async function readFile(sheet, file, says) {
	const resume = sheet.getByRole("region", { name: "Resume" });
	await resume.locator("input[type=file]").setInputFiles(file);
	await resume.getByText(says).waitFor();
	await resume.getByText(says).scrollIntoViewIfNeeded();
}

/** It is there, and on the part of the page that shows. */
async function inView(target) {
	await target.waitFor();
	await target.page().waitForTimeout(500);
	const { top, height } = await target.evaluate((element) => ({
		height: window.innerHeight,
		top: element.getBoundingClientRect().top,
	}));
	assert.ok(top >= 0 && top < height - 100, `it is at ${top} of ${height}`);
}

async function save(page, sheet) {
	await sheet.getByRole("button", { name: "Save selected" }).click();
	await sheet.waitFor({ state: "hidden" });
	assert.equal(new URL(page.url()).searchParams.get("sheet"), null);
}

export const scenes = [
	{
		as: "nina",
		name: "onboarding",
		play: async ({ open, page, shot, site }) => {
			const { nina } = site.people;
			clear(nina);
			await open("/onboarding");
			await page
				.locator("[data-pick-toggle][aria-pressed=false]")
				.first()
				.click();
			await shot("onboarding-1-tiles");
			await toImportStep(page, "Continue");
			await shot("onboarding-2-empty");
			await readGithub(page, "nina-lantern", DONE);
			await shot("onboarding-3-found");
			await page.getByRole("checkbox", { name: /^Location/ }).uncheck();
			// It would replace the name of the account, so it is for her to tick.
			await page.getByRole("checkbox", { name: /^Display name/ }).check();
			await page.getByLabel("Profile handle").fill("x");
			const main = page.getByRole("button", { name: "Save and show my feed" });
			await main.click();
			await inView(page.getByText("Use 3 to 24 letters, numbers"));
			await shot("onboarding-4-handle");
			await page.getByLabel("Profile handle").fill(nina.handle);
			await main.click();
			await page.waitForURL((url) => url.pathname !== "/onboarding");
			await shot("onboarding-5-feed");
			const now = await saved(nina);
			assert.equal(now.displayName, "Nina Lantern");
			assert.equal(now.location ?? "", "");
			assert.match(now.bio, /small readers for long logs/);
			assert.equal(now.websiteUrl, "https://nina-lantern.example/");
		},
	},
	{
		as: "nina",
		name: "onboarding-skip",
		play: async ({ open, page, site }) => {
			clear(site.people.nina);
			await open("/onboarding");
			await toImportStep(page, "Skip");
			await page.getByRole("button", { exact: true, name: "Skip" }).click();
			await page.waitForURL((url) => url.pathname !== "/onboarding");
			assert.equal(await saved(site.people.nina), null);
		},
	},
	{
		as: "nina",
		name: "first-profile",
		play: async ({ open, page, shot, site }) => {
			clear(site.people.nina);
			const sheet = await openSheet(open, page);
			await shot("first-1-sheet");
			await readFile(sheet, kinds.text(RESUME), DONE);
			await shot("first-2-found");
			await sheet.locator("#import-handle").scrollIntoViewIfNeeded();
			await shot("first-2-handle");
			await save(page, sheet);
			await page.waitForURL(/\/people\/nina-newcomer/);
			// The name of the account stays: the other one was not ticked.
			await page.getByRole("heading", { name: "Nina Newcomer" }).waitFor();
			await shot("first-3-page");
			await page.reload();
			await page.getByText("Summary words of a made-up person").waitFor();
		},
	},
	{
		as: "gil",
		name: "github-linked",
		play: async ({ open, page, shot, site }) => {
			const { gil } = site.people;
			await startOver(gil);
			const sheet = await openSheet(open, page);
			await inView(sheet.getByRole("heading", { name: "GitHub" }));
			await shot("linked-1-sheet");
			const read = sheet.getByRole("button", { name: "Read GitHub" });
			await read.click();
			await sheet.getByText(DONE).waitFor();
			await shot("linked-2-found");
			const box = (name) => sheet.getByRole("checkbox", { name });
			assert.equal(await box(/^Location/).isChecked(), true);
			assert.equal(await box(/^Headline/).isChecked(), false);
			assert.equal(await box(/someone-elses|put-away/).count(), 0);
			for (const name of [/harbour-log-reader/, /a-very-long/, /no-words/]) {
				await box(name).check();
			}
			await shot("linked-3-projects");
			await sheet.getByRole("button", { name: "Save selected" }).click();
			await inView(sheet.getByText("Write one line about no-words-yet"));
			await shot("linked-4-one-line");
			await sheet
				.getByLabel("One line about no-words-yet")
				.fill("Counts boats that come in at night");
			await save(page, sheet);
			await page.getByText("Your profile is saved").waitFor();
			await shot("linked-5-saved");
			await page.reload();
			await page.getByText("harbour-log-reader").first().waitFor();
			await shot("linked-6-reload", { fullPage: true });
			const first = projectsOf(gil);
			assert.equal(first.length, 3);
			const now = await saved(gil);
			assert.equal(now.headline, "Builds small tools");
			assert.equal(now.location, "Porto, Portugal");
			// The same again: nothing is added twice.
			await openSheet(open, page);
			await read.click();
			await sheet.getByText(DONE).waitFor();
			assert.equal(await box(/^Location/).count(), 0);
			for (const name of [/harbour-log-reader/, /a-very-long/]) {
				await box(name).check();
			}
			await sheet.getByRole("button", { name: "Save selected" }).click();
			await page.getByText("2 projects were already on your page").waitFor();
			await shot("linked-7-again");
			assert.deepEqual(projectsOf(gil), first);
		},
	},
	{
		as: "linker",
		expected: [400, 404, 503].map((code) => `import/github answered ${code}`),
		name: "github-typed",
		play: async ({ open, page, shot, site }) => {
			await startOver(site.people.linker, EMPTY);
			const sheet = await openSheet(open, page);
			await readGithub(sheet, "nobody-here", "There is no public GitHub");
			await shot("typed-1-nobody");
			await readGithub(sheet, "not_a_name", "That is not a GitHub username.");
			await readGithub(sheet, "busy-hour", "GitHub is busy with our requests");
			await shot("typed-2-busy");
			await readGithub(sheet, "nina-lantern", DONE);
			await sheet.getByRole("checkbox", { name: /^Display name/ }).check();
			await shot("typed-3-found");
			await save(page, sheet);
			// The same again: the profile has all of it.
			await openSheet(open, page);
			await readGithub(sheet, "nina-lantern", "Your profile already has");
			await shot("typed-4-again");
		},
	},
	{
		as: "linker",
		name: "back",
		play: async ({ open, page, shot, site }) => {
			await startOver(site.people.linker, EMPTY);
			await open("/people/lena-links");
			await page.getByRole("button", { name: "Edit profile" }).first().click();
			const edit = page.getByRole("dialog", { name: "Edit profile" });
			await edit.getByLabel(/headline/i).fill("Typed by hand");
			await shot("back-1-edit");
			await edit
				.getByRole("button", { name: "Fill from GitHub or a link" })
				.click();
			const sheet = page.getByRole("dialog", SHEET);
			await readGithub(sheet, "nina-lantern", DONE);
			await sheet.getByRole("button", { name: "Edit by hand" }).click();
			assert.equal(
				await edit.getByLabel(/headline/i).inputValue(),
				"Typed by hand"
			);
			await page.keyboard.press("Escape");
			await edit.waitFor({ state: "hidden" });
			await open("/people/lena-links");
			await page.getByRole("button", { name: "Edit profile" }).first().click();
			await edit.waitFor();
			await page.goBack();
			await edit.waitFor({ state: "hidden" });
			assert.equal(new URL(page.url()).pathname, "/people/lena-links");
			await shot("back-2-closed");
		},
	},
	{
		as: "linker",
		expected: ["import/links answered 400"],
		name: "links",
		play: async ({ open, page, shot, site }) => {
			const { linker: lena } = site.people;
			await startOver(lena, EMPTY);
			const sheet = await openSheet(open, page);
			await readLinks(sheet, "", "Paste a link first.");
			const six = Array.from(
				{ length: 6 },
				(_, at) => `https://a.example/${at}`
			);
			await readLinks(sheet, six.join("\n"), "Read up to 5 links at a time.");
			await readLinks(sheet, "my site", "Use full web addresses");
			await shot("links-1-problem");
			await readLinks(
				sheet,
				"https://no-such-site.example/a/very/long/address/that/goes/on/and/on",
				"We could not read"
			);
			await shot("links-2-unread");
			await readLinks(
				sheet,
				"https://lena-links.example https://paper-boat.example/made https://refuses-readers.example/work",
				"Pick what to keep from the rest below."
			);
			await shot("links-3-some");
			await sheet.getByRole("checkbox", { name: /Paper Boat/ }).check();
			await shot("links-4-ticked");
			await save(page, sheet);
			assert.deepEqual(projectsOf(lena), ["Paper Boat"]);
			await shot("links-5-saved");
			await page.reload();
			await page.getByText("Paper Boat").first().waitFor();
			await openSheet(open, page);
			await readLinks(sheet, "https://paper-boat.example/made", DONE);
			await sheet.getByRole("checkbox", { name: /Paper Boat/ }).check();
			await sheet.getByRole("button", { name: "Save selected" }).click();
			await page.getByText("1 project was already on your page").waitFor();
			await shot("links-6-again");
			assert.deepEqual(projectsOf(lena), ["Paper Boat"]);
		},
	},
	{
		as: "linker",
		expected: [413, 415, 422].map((code) => `import/resume answered ${code}`),
		name: "resume",
		play: async ({ open, page, shot, site }) => {
			const { linker: lena } = site.people;
			await startOver(lena, EMPTY);
			const sheet = await openSheet(open, page);
			await readFile(sheet, kinds.picture, "Use a PDF or a plain text file.");
			await shot("resume-1-kind");
			await readFile(sheet, kinds.text(" \n "), "We could not read text");
			await readFile(sheet, kinds.brokenPdf, "We could not read text");
			await shot("resume-2-no-text");
			await readFile(sheet, TOO_LARGE, "Use a file of up to 2 MB.");
			await shot("resume-3-too-large");
			await readFile(sheet, resumePdf, DONE);
			await sheet.getByRole("checkbox", { name: /^Skills/ }).waitFor();
			await shot("resume-4-found");
			await sheet.getByRole("checkbox", { name: /^Location/ }).uncheck();
			await save(page, sheet);
			await shot("resume-5-saved");
			await page.reload();
			await shot("resume-6-reload");
			const now = await saved(lena);
			assert.equal(now.headline, "Software Engineer");
			assert.equal(now.location ?? "", "");
			assert.deepEqual(now.skills, ["typescript", "rust", "mongodb"]);
		},
	},
	{
		as: "linker",
		name: "news",
		play: async ({ open, page, shot, site, stamp }) => {
			const { story } = site.imports;
			await open("/news");
			const row = page
				.locator("div")
				.filter({ has: page.locator(`> a[href^="/news/${story}#"]`) })
				.first();
			const like = row.getByRole("button", { name: /^Like/ });
			await like.scrollIntoViewIfNeeded();
			assert.equal(await like.getAttribute("aria-pressed"), "false");
			await like.click();
			await row.getByRole("button", { name: "Like, 1 like" }).waitFor();
			await shot("news-1-liked");
			await row.locator(`a[href^="/news/${story}#"]`).click();
			await page.waitForURL(new RegExp(`/news/${story}`));
			const liked = page
				.getByRole("main")
				.getByRole("button", { name: "Like, 1 like" });
			await liked.waitFor();
			assert.equal(await liked.getAttribute("aria-pressed"), "true");
			// The bubble opens the story at its replies.
			await inView(page.getByRole("heading", { name: /^Replies/ }));
			await shot("news-2-story");
			await page.getByRole("button", { name: /^Reply to / }).click();
			const words = `This helped me on ${stamp}. Averyveryverylongwordwithoutanyspaceinitthatmustwrapinsideofthecolumn`;
			await page.locator("[contenteditable=true]").fill(words);
			await shot("news-3-writing");
			await page
				.getByRole("tabpanel")
				.getByRole("button", { exact: true, name: "Reply" })
				.click();
			await page.getByText(`This helped me on ${stamp}`).first().waitFor();
			await shot("news-4-sent");
			await page.reload();
			await page.getByText(`This helped me on ${stamp}`).first().waitFor();
			await liked.click();
			await page
				.getByRole("main")
				.getByRole("button", { exact: true, name: "Like" })
				.first()
				.waitFor();
			await shot("news-5-reload", { fullPage: true });
		},
	},
	{
		name: "news-visitor",
		play: async ({ open, page, shot, site }) => {
			await open(`/news/${site.imports.story}`);
			await shot("visitor-1-story");
			await page
				.getByRole("main")
				.getByRole("button", { name: /^Like/ })
				.first()
				.click();
			await page.waitForURL(/signup/);
			await shot("visitor-2-sign-up");
			await page.goBack();
			await page.waitForURL(new RegExp(`/news/${site.imports.story}`));
			await shot("visitor-3-back");
		},
	},
];
