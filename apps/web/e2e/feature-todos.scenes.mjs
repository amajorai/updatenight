// The todo list on a person's page (#129), and what comes in from GitHub.

import assert from "node:assert/strict";
import { BEA, hub, MERGED, TESS } from "./feature-todos.github.mjs";
import { API, mongo, mongoJson } from "./real-site.stack.mjs";

const CRON_SECRET = "made-up-for-the-test";

export const switches = {
	CRON_SECRET,
	GITHUB_CLIENT_ID: "made-up",
	GITHUB_CLIENT_SECRET: "made-up",
	GITHUB_PUBLIC_TOKEN: "made-up",
	TODO_GITHUB_ENABLED: "true",
};

/** Somebody whose GitHub the import really reads, used by no other feature. */
async function addMember({ people }, name, { id, login }) {
	const Person = people.blank.constructor;
	const person = new Person(name, login);
	await person.join();
	await person.profile();
	mongo(`
		const user = db.user.findOne({ email: "${login}@example.com" });
		const own = db.account.findOne({ userId: { $in: [user._id, String(user._id)] } });
		const now = new Date();
		db.account.insertOne({ userId: own.userId, providerId: "github", accountId: "${id}", createdAt: now, updatedAt: now });
	`);
	return person;
}

export async function prepare(site) {
	const { project } = site;
	site.people.tess = await addMember(site, "Tess Merge", TESS);
	site.people.bea = await addMember(site, "Bea Busy", BEA);
	mongo(`
		const user = db.user.findOne({ email: "ada@example.com" });
		const own = db.account.findOne({ userId: { $in: [user._id, String(user._id)] } });
		const now = new Date();
		db.account.insertOne({ userId: own.userId, providerId: "github", accountId: "424242", createdAt: now, updatedAt: now });
		const ago = (hours) => new Date(now - hours * 3600000);
		const typed = { source: "manual", projectId: null, doneAt: null, hiddenAt: null, removedAt: null, repoHidden: false };
		const github = (nr, kind, text, hours) => ({
			...typed, source: "github", doneAt: ago(hours), sourceKey: "made-up-" + nr, sourceKind: kind,
			sourceRepo: "example/log-lantern", sourceRepoId: "made-up", text,
			sourceUrl: "https://github.com/example/log-lantern/" + (kind === "issue" ? "issues/" : "pull/") + nr,
		});
		db.todoitems.insertMany([
			{ ...typed, text: "Read the long log from Tuesday and write down every step the agent took before it stopped, with the tool it called and what came back", projectId: ${JSON.stringify(project)} },
			{ ...typed, text: "Answer the mail about the price page" },
			{ ...typed, text: "Ship the new log reader", doneAt: ago(3), projectId: ${JSON.stringify(project)} },
			{ ...typed, text: "Draw the icon again", doneAt: ago(50) },
			github(11, "issue", "The reader stops at an empty line", 5),
			github(12, "pull-request", "Read a log of 2 GB without filling the memory", 27),
		].map((one, nr) => ({ ...one, userId: String(user._id), createdAt: ago(60 - nr), updatedAt: ago(nr) })));
	`);
}

/** A row of an open menu: a menu item, on a phone a button in the drawer. */
const row = (page, name) =>
	page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }))
		.or(page.getByRole("dialog").getByRole("link", { name }));

const PAGE = "/people/ada?tab=todos";
const HERS = `/people/${TESS.login}?tab=todos`;
const ISSUE = "The lamp stays dark after a restart";
const PULL = "Open the gate with one key";
const NOT_HERS = [
	"Merged long before the switch",
	"Work in a private place",
	"Closed by somebody else",
];

/** The half hour between two looks at GitHub is over, and the import runs. */
async function runImport({ id } = TESS) {
	mongo(
		`db.todogithubs.updateOne({ githubId: "${id}" }, { $set: { nextRunAt: new Date(0) } })`
	);
	const answer = await fetch(`${API}/api/cron/todo-github`, {
		headers: { Connection: "close", "x-cron-secret": CRON_SECRET },
		method: "POST",
	});
	const body = await answer.json();
	assert.equal(body.enabled, true, JSON.stringify(body));
	assert.equal(body.failed, 0, JSON.stringify(body));
}

const importSwitch = (page) =>
	page.getByRole("switch", {
		name: "closed issues and merged pull requests",
	});

async function seesOnlyHers(page) {
	await page.getByText(ISSUE).waitFor();
	await page.getByText(PULL).waitFor();
	for (const text of [ISSUE, PULL]) {
		assert.equal(await page.getByText(text).count(), 1, `${text}: once`);
	}
	for (const text of NOT_HERS) {
		assert.equal(await page.getByText(text).count(), 0, text);
	}
}

export const scenes = [
	{
		as: "ada",
		name: "own-list",
		play: async ({ open, page, shot, view }) => {
			const text = `Try the reader at ${view.name}`;
			await open(PAGE);
			await page.getByLabel("New todo").waitFor();
			await shot("1-own-list", { fullPage: true });
			await page.getByLabel("New todo").fill(text);
			await shot("2-typed");
			await page.getByRole("button", { exact: true, name: "Add" }).click();
			await page.getByLabel(`Finish: ${text}`).waitFor();
			await shot("3-added");
			await page.getByLabel(`Finish: ${text}`).click();
			await page.getByLabel(`Reopen: ${text}`).waitFor();
			await shot("4-finished", { fullPage: true });
			await page.getByRole("button", { name: `More for ${text}` }).click();
			await shot("5-menu");
			await row(page, "Edit todo").click();
			const field = page.getByLabel("Todo", { exact: true });
			await field.fill(`${text}, twice`);
			await shot("6-edit");
			await page.getByRole("button", { exact: true, name: "Save" }).click();
			await page.getByLabel(`Reopen: ${text}, twice`).waitFor();
			await page
				.getByRole("button", { name: "More for Read a log of 2 GB" })
				.click();
			await row(page, "Change project").click();
			await shot("7-project");
			await page.getByRole("button", { exact: true, name: "Cancel" }).click();
			await page.getByRole("button", { name: `More for ${text}` }).click();
			await row(page, "Delete todo").click();
			await page.waitForTimeout(700);
			const sure = page.getByRole("alertdialog");
			if (await sure.count()) {
				await shot("8-delete");
				await sure.getByRole("button", { name: "delete" }).click();
			}
			await page
				.getByLabel(`Reopen: ${text}, twice`)
				.waitFor({ state: "hidden" });
		},
	},
	{
		as: "ada",
		name: "github",
		play: async ({ open, page, shot }) => {
			await open(PAGE);
			const toggle = page.getByRole("switch", {
				name: "closed issues and merged pull requests",
			});
			await toggle.click();
			await page.waitForTimeout(700);
			if ((await toggle.getAttribute("aria-checked")) !== "true") {
				throw new Error("the switch did not go on");
			}
			await toggle.scrollIntoViewIfNeeded();
			await shot("9-github-on");
			await page.reload();
			await page.waitForTimeout(700);
			await toggle.click();
			await shot("10-keep-or-remove");
			await page.getByRole("button", { name: "Switch off and keep" }).click();
			await page.getByText("The reader stops at an empty line").waitFor();
			await shot("11-github-off");
		},
	},
	{
		as: "tess",
		name: "import",
		play: async ({ open, page, shot }) => {
			hub.asked.length = 0;
			hub.shut = false;
			await open(HERS);
			await importSwitch(page).click();
			await page.getByText("The first check runs within the hour.").waitFor();
			await shot("16-import-on");
			await runImport();
			await page.reload();
			await seesOnlyHers(page);
			await shot("17-imported", { fullPage: true });
			for (const words of Object.values(hub.asked[0]).filter(Boolean)) {
				assert.match(words, /is:public/);
				assert.match(words, /tess-merge/);
			}
			// The same hours again: nothing comes twice.
			await runImport();
			await page.reload();
			await seesOnlyHers(page);
			assert.ok(hub.asked.length >= 2, "GitHub was asked only once");
			assert.equal(
				mongoJson(
					'JSON.stringify(db.todoitems.countDocuments({ sourceKey: { $in: ["made-up-21", "made-up-22", "made-up-23", "made-up-24", "made-up-25"] } }))'
				),
				2
			);
		},
	},
	{
		as: "bo",
		name: "import-visitor",
		play: async ({ open, page, shot }) => {
			await open(HERS);
			await seesOnlyHers(page);
			assert.equal(await importSwitch(page).count(), 0);
			await shot("18-import-visitor");
		},
	},
	{
		as: "tess",
		name: "import-private",
		play: async ({ open, page, shot }) => {
			hub.shut = true;
			await runImport();
			await open(HERS);
			await page.getByText(ISSUE).waitFor();
			assert.equal(await page.getByText(PULL).count(), 0, "still shown");
			await shot("19-repository-private");
			hub.shut = false;
			await runImport();
			await page.reload();
			await seesOnlyHers(page);
			await importSwitch(page).click();
			await page.getByRole("button", { name: "Switch off and remove" }).click();
			await page.getByText(ISSUE).waitFor({ state: "hidden" });
			await page.reload();
			assert.equal(await page.getByText(PULL).count(), 0, "came back");
			await shot("20-removed");
		},
	},
	{
		as: "bea",
		// More than one run reads: the next one goes on where it stopped (#396).
		name: "import-busy-day",
		play: async ({ open, page, shot }) => {
			const here = "/people/bea-busy?tab=todos";
			const added = () =>
				mongoJson(
					"JSON.stringify(db.todoitems.countDocuments({ sourceKey: /^made-up-1...$/ }))"
				);
			await open(here);
			await importSwitch(page).click();
			await page.getByText("The first check runs within the hour.").waitFor();
			mongo(
				`db.todogithubs.updateOne({ githubId: "${BEA.id}" }, { $set: { enabledAt: new Date(Date.now() - 6 * 3600000) } })`
			);
			await runImport(BEA);
			const first = added();
			assert.ok(first > 200 && first < MERGED, `the first run added ${first}`);
			await runImport(BEA);
			assert.equal(added(), MERGED);
			await runImport(BEA);
			assert.equal(added(), MERGED);
			await page.reload();
			await page.getByText(`Small change ${MERGED}`).waitFor();
			await shot("21-busy-day");
			await importSwitch(page).click();
			await page.getByText(`You have ${MERGED} items from GitHub`).waitFor();
			await shot("22-busy-day-off");
			await page.getByRole("button", { name: "Switch off and remove" }).click();
			await page
				.getByText(`Small change ${MERGED}`)
				.waitFor({ state: "hidden" });
			assert.equal(added(), 0);
		},
	},
	{
		as: "bo",
		name: "visitor",
		play: async ({ open, page, shot }) => {
			await open(PAGE);
			await page.getByText("Answer the mail about the price page").waitFor();
			if (await page.getByLabel("New todo").count()) {
				throw new Error("a visitor can add to the list");
			}
			await shot("12-visitor", { fullPage: true });
			await page
				.getByRole("button", { name: "More for Answer the mail" })
				.click();
			await row(page, "Report todo").click();
			await shot("13-report");
		},
	},
	{
		as: "bo",
		name: "empty",
		play: async ({ open, shot }) => {
			await open("/people/bo-harbour?tab=todos");
			await shot("14-empty");
		},
	},
	{
		name: "signed-out",
		play: async ({ open, shot }) => {
			await open(PAGE);
			await shot("15-signed-out");
		},
	},
];
