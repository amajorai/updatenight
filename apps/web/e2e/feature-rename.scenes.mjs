// Names that change in place (#725): a chat, a folder, a stack, a project, a
// to-do, a draft and a team. The keys alone are in editable.test.tsx; here
// are the clicks, the input method, a save that fails, and that the text
// stays where it is when it turns into a field.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { panel as chat } from "./feature-ai-chat.look.mjs";
import { MODEL } from "./feature-ai-chat.outside.mjs";
import {
	clicksInside,
	failing,
	imeKeys,
	menuRow,
	nameButton,
	nameField,
	sameSpot,
	saved,
	says,
	started,
	wordsAt,
} from "./feature-rename.steps.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** The chat panel only shows with a model. None is asked here. */
export const switches = {
	OPENCODE_API_KEY: "made-up-for-the-test",
	OPENCODE_BASE_URL: `${MODEL}/v1`,
};

const TOOL = ["Inkwell Ledger", "inkwell-ledger"];
const ABOUT = "It keeps the times of every ferry that leaves at night.";
/** The browser writes the 503 down, and nothing else may go wrong. */
const FAILS = ["answered 503", "console:"];

const isPhone = (view) => view.width < 500;
const quoted = JSON.stringify;

/** Romy owns one of everything that has a name. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const romy = new Person("Romy Inkwell", "romy-inkwell");
	await romy.join();
	await romy.profile();
	Object.assign(people, { romy });
	const { tool, userId } = mongoJson(`
		const at = new Date(Date.now() - 30 * 86400000);
		const brandId = db.brands.insertOne({
			name: "Inkwell Works", slug: "inkwell-works",
			website: "https://example.com", description: "Makes the tool of this look.",
			verified: true, createdAt: at, updatedAt: at,
		}).insertedId;
		const tool = String(db.entries.insertOne({
			kind: "tool", name: ${quoted(TOOL[0])}, slug: ${quoted(TOOL[1])}, brandId,
			tagline: "Keeps names in order", description: "A made-up entry of the test site.",
			homepageUrl: "https://example.com/ink", categories: ["Developer Tools"],
			tags: ["names"], pricing: "free",
			body: { overview: "It keeps names.", keyFeatures: ["Names"], gettingStarted: "Open it." },
			status: "published", source: { kind: "manual" }, viewCount: 0,
			publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at,
		}).insertedId);
		JSON.stringify({ tool, userId: String(db.user.findOne({ email: ${quoted(romy.email)} })._id) });
	`);
	const project = await romy.call("POST", "/community/projects", {
		category: "Developer tools",
		description: ABOUT,
		tagline: "Every ferry after dark",
		tags: ["agents"],
		title: "Nightferry log",
		type: "tool",
	});
	const stack = await romy.call("POST", "/stacks", {
		items: [{ id: tool, kind: "tool" }],
		listed: false,
		title: "Nightferry tools",
	});
	const team = await romy.call("POST", "/auth/organization/create", {
		name: "Nightferry crew",
		slug: "nightferry-crew",
	});
	return {
		project: project?.project?.id ?? project?.id,
		stack: stack?.id,
		team: team?.id ?? team?.data?.id,
		tool,
		userId,
	};
}

/** A folder of its own in every view, with the tool in it. */
async function makeFolder({ people, rename }) {
	mongo(`
		const mine = { userId: { $in: ["${rename.userId}", new ObjectId("${rename.userId}")] } };
		db.saves.deleteMany(mine);
		db.getCollection("collections").deleteMany(mine);
	`);
	const { _id } = await people.romy.call("POST", "/library/collections", {
		name: "Nightferry",
	});
	await people.romy.call("POST", "/library/saves", {
		collectionIds: [_id],
		entryId: rename.tool,
	});
	return async () => {
		const all = await people.romy.call("GET", "/library/collections");
		const list = Array.isArray(all) ? all : all.collections;
		return list.find((one) => one._id === _id)?.name;
	};
}

export const scenes = [
	{
		as: "romy",
		expected: FAILS,
		name: "project",
		play: async ({ open, page, quiet, shot, site, view }) => {
			const { romy } = site.people;
			const address = `/community/projects/${site.rename.project}`;
			const OLD = "Nightferry log";
			const LABEL = "Project name";
			await romy.call("PATCH", address, { title: OLD });
			const title = async () => {
				const answer = await romy.call("GET", address);
				return (answer.project ?? answer).title;
			};
			await open(`/projects/${site.rename.project}`);
			const heading = page.getByRole("heading", { level: 1 });
			const name = (words) => nameButton(heading, words);

			// A click: all of it is selected and nothing moves.
			const before = await wordsAt(name(OLD));
			await shot("project-1-name");
			await name(OLD).click();
			const field = await started(page, LABEL, view);
			sameSpot(before, await wordsAt(field), LABEL);
			await shot("project-2-field");
			await clicksInside(field);
			await page.keyboard.type("Something");
			await page.keyboard.press("Escape");
			await name(OLD).waitFor();
			sameSpot(before, await wordsAt(name(OLD)), "after Escape");

			// From here with the keys: the focus is back on the name.
			await page.keyboard.press("F2");
			await started(page, LABEL, view);
			await page.keyboard.type("夜行船");
			await imeKeys(field);
			assert.equal(await title(), OLD);
			await field.fill("  ");
			await page.keyboard.press("Enter");
			await says(page, "Project name can't be empty.");
			await name(OLD).waitFor();

			// Not saved: the old name is back, with the reason.
			const works = await failing(page, `**/api${address}`);
			await name(OLD).click();
			await started(page, LABEL, view);
			await page.keyboard.type("Never kept");
			await page.keyboard.press("Enter");
			await says(page, "The name could not be saved. Try again.");
			await name(OLD).waitFor();
			await shot("project-3-not-saved");
			await works();

			await name(OLD).click();
			await started(page, LABEL, view);
			await page.keyboard.type("Lantern ferry");
			await page.keyboard.press("Enter");
			await name("Lantern ferry").waitFor();
			await saved(page, title, "Lantern ferry");
			await quiet();

			// A click outside saves too. A long name wraps as it does as text.
			const LONG = `Lantern ferry${" and every boat after dark".repeat(3)}`;
			await name("Lantern ferry").click();
			await started(page, LABEL, view);
			await page.keyboard.type(LONG);
			const typed = await wordsAt(field);
			await shot("project-4-long");
			await page.getByText(ABOUT).first().click();
			await name(LONG).waitFor();
			sameSpot(typed, await wordsAt(name(LONG)), "a long name");
			await saved(page, title, LONG);
			await quiet();
			await page.reload();
			await name(LONG).waitFor();
		},
	},
	{
		as: "romy",
		name: "stack",
		play: async ({ open, page, quiet, shot, site, view }) => {
			const { romy } = site.people;
			const id = site.rename.stack;
			const LABEL = "Stack name";
			await romy.call("PATCH", `/stacks/${id}`, { title: "Nightferry tools" });
			const title = async () => (await romy.call("GET", `/stacks/${id}`)).title;
			await open(`/stacks/${id}`);
			const heading = page.getByRole("heading", { level: 1 });
			const old = nameButton(heading, "Nightferry tools");
			const before = await wordsAt(old);
			await old.click();
			const field = await started(page, LABEL, view);
			sameSpot(before, await wordsAt(field), LABEL);
			await shot("stack-1-page");
			await page.keyboard.type("Lantern tools");
			await page.keyboard.press("Enter");
			await nameButton(heading, "Lantern tools").waitFor();
			await saved(page, title, "Lantern tools");
			await quiet();

			// In the list a click opens it: Rename and F2 are beside that.
			await open("/stacks/yours");
			const link = (name) => page.getByRole("link", { exact: true, name });
			await link("Lantern tools").waitFor();
			await page
				.getByRole("button", { exact: true, name: "Rename" })
				.first()
				.click();
			await started(page, LABEL, view);
			await shot("stack-2-list");
			await page.keyboard.type("Harbour tools");
			await page.keyboard.press("Enter");
			await link("Harbour tools").waitFor();
			await saved(page, title, "Harbour tools");
			await page.keyboard.press("F2");
			await started(page, LABEL, view);
			await page.keyboard.press("Escape");
			await link("Harbour tools").click();
			await page.waitForURL(`**/stacks/${id}`);
		},
	},
	{
		as: "romy",
		expected: FAILS,
		name: "folder-panel",
		play: async ({ open, page, shot, site, view }) => {
			const LABEL = "Folder name";
			const folder = await makeFolder(site);
			await open(`/tools/${TOOL[1]}`);
			await page
				.getByRole("button", {
					exact: true,
					name: `${TOOL[0]} saved, open options`,
				})
				.filter({ visible: true })
				.first()
				.click();
			const panel = page.getByRole("dialog", { name: "Added to Saved" });
			const old = panel.getByRole("button", {
				exact: true,
				name: "Nightferry",
				pressed: true,
			});
			await old.hover();
			await shot("folder-1-panel");
			await nameButton(panel, "Rename Nightferry").click();
			const field = await started(page, LABEL, view);
			await shot("folder-2-field");
			await imeKeys(field);
			// Escape ends the editing and not the panel.
			await page.keyboard.press("Escape");
			await old.waitFor();

			const works = await failing(page, "**/api/library/collections/*");
			await page.keyboard.press("F2");
			await started(page, LABEL, view);
			await page.keyboard.type("Never kept");
			await page.keyboard.press("Enter");
			await says(page, "Could not rename this folder. Try again.");
			await old.waitFor();
			await works();

			await nameButton(panel, "Rename Nightferry").click();
			await started(page, LABEL, view);
			await page.keyboard.type("Lanterns");
			await page.keyboard.press("Enter");
			// The tool is still in it: the rename was no click on the folder.
			await panel
				.getByRole("button", { exact: true, name: "Lanterns", pressed: true })
				.waitFor();
			await saved(page, folder, "Lanterns");
		},
	},
	{
		as: "romy",
		name: "folder-library",
		play: async ({ open, page, quiet, shot, site, view }) => {
			const LABEL = "Folder name";
			const folder = await makeFolder(site);
			await open("/library");
			const pill = (name) =>
				page.getByRole("button", { name: new RegExp(`^${name}\\s*1$`) });
			await pill("Nightferry").waitFor();
			await nameButton(page, "More for Nightferry").click();
			await menuRow(page, /^Rename/).waitFor();
			await shot("library-1-menu");
			await menuRow(page, /^Rename/).click();
			await started(page, LABEL, view);
			await shot("library-2-field");
			await page.keyboard.type("Lanterns");
			await page.keyboard.press("Enter");
			await pill("Lanterns").waitFor();
			await saved(page, folder, "Lanterns");
			await quiet();
			if (isPhone(view)) {
				return;
			}
			await pill("Lanterns").dblclick();
			await started(page, LABEL, view);
			await page.keyboard.type("Harbours");
			await page.getByRole("heading", { level: 1 }).click();
			await pill("Harbours").waitFor();
			await saved(page, folder, "Harbours");
			// The two clicks undid each other: it does not filter.
			assert.equal(
				await pill("Harbours").getAttribute("aria-pressed"),
				"false"
			);
		},
	},
	{
		as: "romy",
		expected: FAILS,
		name: "chat",
		play: async ({ open, page, shot, site, view }) => {
			const LABEL = "Chat name";
			const { userId } = site.rename;
			const chatId = `rename-${view.name}`;
			mongo(`
				db.agentconversations.deleteMany({ userId: "${userId}" });
				db.agentconversations.insertMany(["Nightferry times", "Which lamp is best"].map((title, nr) => ({
					userId: "${userId}", chatId: nr ? "${chatId}-other" : "${chatId}", title, renamed: false,
					messages: [{ id: "a", role: "user", parts: [{ type: "text", text: title }] }], messageCount: 1,
					createdAt: new Date(), updatedAt: new Date(Date.now() - nr * 60000),
				})));
			`);
			const title = () =>
				mongoJson(
					`JSON.stringify(db.agentconversations.findOne({ chatId: "${chatId}", userId: "${userId}" }).title)`
				);
			await open("/");
			await page.getByTestId("agent-launcher").click();
			await chat(page)
				.getByRole("link", { exact: true, name: "History" })
				.click();
			const row = (name) =>
				chat(page).getByRole("button", { name: new RegExp(`^${name}`) });
			await row("Nightferry times").waitFor();
			await shot("chat-1-list");
			await nameButton(chat(page), "Rename Nightferry times").click();
			const field = await started(page, LABEL, view);
			await shot("chat-2-field");
			await imeKeys(field);
			await page.keyboard.press("Escape");
			await row("Nightferry times").waitFor();

			const works = await failing(page, `**/*${chatId}*`);
			await page.keyboard.press("F2");
			await started(page, LABEL, view);
			await page.keyboard.type("Never kept");
			await page.keyboard.press("Enter");
			await says(page, "Couldn't reach Update Night. Try again.");
			await row("Nightferry times").waitFor();
			await works();

			await nameButton(chat(page), "Rename Nightferry times").click();
			await started(page, LABEL, view);
			await page.keyboard.type("Lantern times");
			await page.keyboard.press("Enter");
			await row("Lantern times").waitFor();
			await saved(page, title, "Lantern times");
			await shot("chat-3-renamed");
		},
	},
	{
		as: "romy",
		name: "todo",
		play: async ({ open, page, shot, site, view }) => {
			const LABEL = "Todo";
			const { userId } = site.rename;
			mongo(`
				db.todoitems.deleteMany({ userId: "${userId}" });
				db.todoitems.insertOne({
					userId: "${userId}", source: "manual", text: "Nightferry lamps need new oil",
					projectId: null, doneAt: null, hiddenAt: null, removedAt: null, repoHidden: false,
					createdAt: new Date(), updatedAt: new Date(),
				});
			`);
			const text = () =>
				mongoJson(
					`JSON.stringify(db.todoitems.findOne({ userId: "${userId}" }).text)`
				);
			const shown = (words) =>
				page.getByText(words, { exact: true }).filter({ visible: true });
			await open("/people/romy-inkwell?tab=todos");
			await shown("Nightferry lamps need new oil").waitFor();
			await nameButton(page, "More for Nightferry lamps need new oil").click();
			await menuRow(page, /^Rename/).waitFor();
			await shot("todo-1-menu");
			await menuRow(page, /^Rename/).click();
			await started(page, LABEL, view);
			await shot("todo-2-field");
			await page.keyboard.type("Fill the lamps");
			await page.keyboard.press("Enter");
			await shown("Fill the lamps").waitFor();
			await saved(page, text, "Fill the lamps");
			if (isPhone(view)) {
				// A tap while scrolling starts nothing.
				await shown("Fill the lamps").click();
				await page.waitForTimeout(300);
				assert.equal(await nameField(page, LABEL).count(), 0);
				return;
			}
			const before = await wordsAt(nameButton(page, "Fill the lamps"));
			await nameButton(page, "Fill the lamps").click();
			const field = await started(page, LABEL, view);
			sameSpot(before, await wordsAt(field), LABEL);
			await clicksInside(field);
			await page.keyboard.press("Escape");
			await nameButton(page, "Fill the lamps").waitFor();
		},
	},
	{
		as: "romy",
		name: "draft",
		play: async ({ open, page, shot, site, view }) => {
			const LABEL = "Article title";
			const { romy } = site.people;
			const id = randomUUID().replaceAll("-", "").slice(0, 24);
			const old = `Nightferry ${view.name}`;
			await romy.call("PUT", `/community/articles/${id}/draft`, {
				markdown: "Half a thought.",
				title: old,
			});
			const draft = async () => {
				const answer = await romy.call(
					"GET",
					`/community/articles/${id}/draft`
				);
				return answer.draft ?? answer;
			};
			await open("/articles/drafts");
			await nameButton(page, `Rename the draft ${old}`).click();
			await started(page, LABEL, view);
			await shot("draft-1-field");
			await page.keyboard.type(`Lantern ${view.name}`);
			await page.keyboard.press("Enter");
			const link = page.getByRole("link", {
				name: new RegExp(`^Lantern ${view.name}`),
			});
			await link.waitFor();
			await saved(
				page,
				async () => (await draft()).title,
				`Lantern ${view.name}`
			);
			assert.equal((await draft()).markdown, "Half a thought.");
			await page.keyboard.press("F2");
			await started(page, LABEL, view);
			await page.keyboard.press("Escape");
			await link.click();
			await page.waitForURL(new RegExp(id));
		},
	},
	{
		as: "romy",
		name: "team",
		play: async ({ open, page, quiet, shot, site, view }) => {
			const LABEL = "Publisher name";
			const { team } = site.rename;
			const which = `{ _id: { $in: ["${team}", new ObjectId("${team}")] } }`;
			mongo(
				`db.organization.updateOne(${which}, { $set: { name: "Nightferry crew" } })`
			);
			const name = () =>
				mongoJson(`JSON.stringify(db.organization.findOne(${which}).name)`);
			await open("/org/nightferry-crew");
			const old = nameButton(page.getByRole("main"), "Nightferry crew");
			const before = await wordsAt(old);
			await old.click();
			const field = await started(page, LABEL, view);
			if (!isPhone(view)) {
				sameSpot(before, await wordsAt(field), LABEL);
			}
			await shot("team-1-field");
			await page.keyboard.type("Lantern crew");
			await page.keyboard.press("Enter");
			await nameButton(page.getByRole("main"), "Lantern crew").waitFor();
			await saved(page, name, "Lantern crew");
			await quiet();
			await shot("team-2-renamed");
		},
	},
];
