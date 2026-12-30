// The todo list on a person's page (#129), and what comes in from GitHub.

import { mongo } from "./real-site.stack.mjs";

export const switches = {
	GITHUB_CLIENT_ID: "made-up",
	GITHUB_CLIENT_SECRET: "made-up",
	GITHUB_PUBLIC_TOKEN: "made-up",
	TODO_GITHUB_ENABLED: "true",
};

export function prepare({ project }) {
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
