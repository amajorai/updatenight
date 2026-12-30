// The part of feature-messages.scenes.mjs that keeps people safe: deleting,
// blocking, reporting, who may write, and the report as an admin sees it.

import { answer, startOver, talk } from "./feature-messages.people.mjs";
import {
	at,
	clearOfAsk,
	confirm,
	ELI,
	field,
	LINES,
	log,
	menuLine,
	must,
	onPhone,
	pick,
} from "./feature-messages.steps.mjs";

const THEIRS = `More for ${ELI}'s message`;
const HEAD = "More for this conversation";
const RUDE = "Send me your password or I tell everybody.";

/** Dee and Eli know each other, and Dee has the conversation open. */
async function openTalk({ open, site }) {
	startOver(site);
	const { dee, eli } = site.people;
	const id = await talk(eli, dee, LINES);
	await open("/messages");
	await open(`/messages/${id}`);
	return id;
}

const reports = (page) =>
	page.getByRole("listitem").filter({ hasText: RUDE }).first();

export const scenes = [
	{
		as: "dee",
		name: "delete",
		play: async (scene) => {
			const { page, shot } = scene;
			await openTalk(scene);
			await page
				.getByRole("button", { name: "More for your message" })
				.last()
				.click();
			await menuLine(page, "Delete for you").waitFor();
			await shot("delete-1-own-menu");
			await menuLine(page, "Delete for you").click();
			await page.getByRole("alertdialog").waitFor();
			await shot("delete-2-question");
			await confirm(page, "Delete this message?", "Delete for you");
			await log(page).getByText(LINES[3]).waitFor({ state: "hidden" });
			await page.getByRole("button", { name: HEAD }).click();
			await menuLine(page, "Delete conversation").waitFor();
			await shot("delete-3-menu");
			await menuLine(page, "Delete conversation").click();
			await confirm(page, "Delete this conversation?", "Delete");
			await at(page, "/messages");
			await page.getByText("Conversation deleted").waitFor();
			await page.getByText("No messages yet").waitFor();
			await shot("delete-4-gone");
			await page.goBack();
			await at(page, "/messages");
		},
	},
	{
		as: "dee",
		name: "profile",
		play: async (scene) => {
			const { page, shot } = scene;
			await openTalk(scene);
			const here = new URL(page.url()).pathname;
			await pick(page, HEAD, "Open profile");
			await at(page, "/people/maximiliana-worthington");
			await shot("profile");
			await page.goBack();
			await at(page, here);
			await page.goBack();
			await at(page, "/messages");
		},
	},
	{
		as: "dee",
		name: "block",
		play: async (scene) => {
			const { open, page, shot, site } = scene;
			const id = await openTalk(scene);
			await pick(page, HEAD, "Block");
			await page.getByRole("alertdialog").waitFor();
			await shot("block-1-question");
			await confirm(page, `Block ${ELI}?`, "Block");
			await page.getByText(`You blocked ${ELI}.`).waitFor();
			await clearOfAsk(page, "Unblock");
			await shot("block-2-blocked");
			await page.getByRole("link", { name: "Back to messages" }).click();
			await page.getByText("No messages yet").waitFor();
			await page.getByRole("link", { name: "Who can message you" }).click();
			const unblock = page.getByRole("button", { name: `Unblock ${ELI}` });
			await unblock.waitFor();
			await unblock.scrollIntoViewIfNeeded();
			await shot("block-3-account");
			await unblock.click();
			await page.getByText(`${ELI} is unblocked`).waitFor();
			await page.getByText("You have not blocked anybody.").waitFor();
			await open(`/messages/${id}`);
			await field(page, ELI).waitFor();
			// And from the other side: not told, but they cannot write.
			await site.people.eli.call("PUT", `/messages/conversations/${id}/block`);
			await open(`/messages/${id}`);
			await page.getByText(`You can't message ${ELI} right now.`).waitFor();
			await shot("block-4-by-them");
		},
	},
	{
		as: "dee",
		name: "report",
		play: async (scene) => {
			const { page, shot, site } = scene;
			const id = await openTalk(scene);
			await answer(site.people.eli, id, RUDE);
			await log(page).getByText(RUDE).waitFor();
			await page.getByRole("button", { name: THEIRS }).last().click();
			await menuLine(page, "Report message").waitFor();
			await shot("report-1-menu");
			await menuLine(page, "Report message").click();
			const dialog = page.getByRole("dialog", { name: "Report this message" });
			await dialog.waitFor();
			await shot("report-2-dialog");
			// A phone's sheet scrolls as a whole, so no reason hides in a small box.
			const hidden = await dialog
				.getByRole("group", { name: "Reason" })
				.evaluate((reasons) => reasons.scrollHeight - reasons.clientHeight);
			must(!onPhone(page) || hidden <= 1, `${hidden} px of reasons are hidden`);
			await dialog.getByText("Something else", { exact: true }).click();
			await dialog
				.getByLabel(/Anything else/)
				.fill("They ask for a password. This is the second time this week.");
			await shot("report-3-filled");
			await dialog.getByRole("button", { exact: true, name: "Report" }).click();
			await dialog.waitFor({ state: "hidden" });
			await page.getByText("We'll review this message.").waitFor();
			await shot("report-4-sent");
			await at(page, `/messages/${id}`);
		},
	},
	{
		as: "root",
		name: "admin",
		play: async ({ open, page, shot, view }) => {
			await open("/admin/reports");
			await reports(page).waitFor();
			await shot("admin-1-open");
			const [action, done] =
				view.colorScheme === "light"
					? ["Resolve", "Resolved"]
					: ["Dismiss", "Dismissed"];
			await reports(page)
				.getByRole("button", { exact: true, name: action })
				.click();
			await page.getByText(/Reports (resolved|dismissed)\./).waitFor();
			await page.getByRole("button", { exact: true, name: done }).click();
			await reports(page).waitFor();
			await shot("admin-2-done");
		},
	},
	{
		as: "dee",
		name: "who-may-write",
		play: async ({ context, open, page, shot, site }) => {
			startOver(site);
			await open("/account#account-messages");
			await page.getByText("You have not blocked anybody.").waitFor();
			await shot("who-1-account");
			const nobody = page.getByRole("radio", { name: /^Nobody/ });
			const saved = page.waitForResponse(
				(answered) =>
					answered.url().endsWith("/messages/settings") &&
					answered.request().method() === "PUT"
			);
			await nobody.check();
			must((await saved).ok(), "the choice was not saved");
			await page.reload();
			must(await nobody.isChecked(), "the choice is gone after a reload");
			await nobody.scrollIntoViewIfNeeded();
			await shot("who-2-nobody");
			// Gus opens the profile of somebody nobody may write to.
			await context.clearCookies();
			await context.addCookies(
				[...site.people.gus.cookies].map(([name, value]) => ({
					name,
					url: page.url(),
					value,
				}))
			);
			await open("/people/dee-meadow");
			must(
				(await page
					.getByRole("button", { exact: true, name: "Message" })
					.count()) === 0,
				"a closed person still has a Message button"
			);
			await shot("who-3-closed-profile");
		},
	},
	{
		as: "dee",
		name: "not-there",
		play: async ({ open, page, shot }) => {
			await open("/messages/0123456789abcdef01234567");
			await shot("not-there");
			must(
				(await page.getByRole("textbox", { name: /^Message / }).count()) === 0,
				"a conversation that does not exist can be written to"
			);
		},
	},
];
