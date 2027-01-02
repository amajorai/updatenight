// Direct messages (#133), used the way two people do: the first message, a
// request, a conversation, deleting, blocking and reporting, who may write,
// and what an admin sees of a report.

import {
	aMinuteApart,
	answer,
	LINK,
	LONG,
	prepare as makePeople,
	startOver,
	talk,
	write,
} from "./feature-messages.people.mjs";
import { scenes as safety } from "./feature-messages.safety.mjs";
import { scenes as sending } from "./feature-messages.sending.mjs";
import {
	at,
	clearOfAsk,
	ELI,
	field,
	inSight,
	LINES,
	log,
	must,
	OPEN,
	onPhone,
	topOf,
} from "./feature-messages.steps.mjs";

export const prepare = makePeople;

export const scenes = [
	{
		name: "visitor",
		play: async ({ open, page, shot }) => {
			await open("/people/gus-mill");
			await shot("visitor-profile");
			await page.getByRole("link", { exact: true, name: "Message" }).click();
			await page.waitForURL(/\/signup/);
			must(
				decodeURIComponent(page.url()).includes("/people/gus-mill"),
				`signing up does not lead back: ${page.url()}`
			);
		},
	},
	{
		as: "hal",
		name: "empty",
		play: async ({ open, page, shot, site }) => {
			startOver(site);
			await open("/messages");
			await page.getByText("No messages yet").waitFor();
			await shot("empty-messages");
			await page.getByRole("link", { name: "Requests" }).click();
			await page.getByText("No requests").waitFor();
			await shot("empty-requests");
			await page.getByRole("link", { name: "Who can message you" }).click();
			await at(page, "/account");
			await page.getByText("You have not blocked anybody.").waitFor();
			await shot("empty-who-can-write");
		},
	},
	{
		as: "dee",
		name: "first",
		play: async ({ open, page, shot, site }) => {
			startOver(site);
			await open("/people/gus-mill");
			const button = page.getByRole("button", { exact: true, name: "Message" });
			const dialog = page.getByRole("dialog", { name: "Message Gus Mill" });
			await button.click();
			await dialog.waitFor();
			await shot("first-1-dialog");
			await dialog.getByLabel("Your message").fill(LONG);
			await shot("first-2-long");
			await dialog.getByRole("button", { name: "Cancel" }).click();
			await dialog.waitFor({ state: "hidden" });
			await at(page, "/people/gus-mill");
			await button.click();
			await dialog.getByLabel("Your message").fill("Hello Gus, one question.");
			// Back closes a phone's sheet and stays on the page.
			await (onPhone(page) ? page.goBack() : page.keyboard.press("Escape"));
			await dialog.waitFor({ state: "hidden" });
			await at(page, "/people/gus-mill");
			await button.click();
			await dialog.getByLabel("Your message").fill("Hello Gus, one question.");
			await dialog.getByRole("button", { exact: true, name: "Send" }).click();
			await at(page, OPEN);
			await page.getByText("Your request was sent.").waitFor();
			await shot("first-3-sent");
			await page.goBack();
			await at(page, "/people/gus-mill");
			await button.click();
			await at(page, OPEN);
			await page.getByRole("link", { name: "Back to messages" }).click();
			await at(page, "/messages");
			await page.getByText("Request sent: Hello Gus").waitFor();
			await shot("first-4-list");
		},
	},
	{
		as: "dee",
		name: "request",
		play: async ({ open, page, shot, site }) => {
			startOver(site);
			const { dee, gus, hal } = site.people;
			await write(gus, dee, "Hello, may I ask how you count the tokens?");
			await write(hal, dee, LONG);
			await open("/messages/requests");
			await shot("request-1-list");
			await page.getByRole("link", { name: /Gus Mill/ }).click();
			await at(page, OPEN);
			await page.getByRole("button", { exact: true, name: "Accept" }).waitFor();
			await clearOfAsk(page, "Accept");
			await shot("request-2-open");
			await page.getByRole("button", { exact: true, name: "Accept" }).click();
			await field(page, "Gus Mill").fill("Of course. By the thousand.");
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await log(page).getByText("By the thousand.").waitFor();
			await shot("request-3-accepted");
			await page.goBack();
			await at(page, "/messages/requests");
			await page.getByRole("link", { name: /Hal Quiet/ }).click();
			await at(page, OPEN);
			await page.getByRole("button", { exact: true, name: "Delete" }).click();
			await page.getByRole("alertdialog").waitFor();
			await shot("request-4-decline");
			await page
				.getByRole("alertdialog")
				.getByRole("button", { exact: true, name: "Delete" })
				.click();
			await at(page, "/messages/requests");
			await page.getByText("No requests").waitFor();
			await shot("request-5-none");
			await page.getByRole("link", { name: "All messages" }).click();
			await page.getByText("You: Of course.").waitFor();
		},
	},
	{
		as: "dee",
		name: "talk",
		play: async ({ open, page, shot, site }) => {
			startOver(site);
			const { dee, eli } = site.people;
			const id = await talk(eli, dee, [
				...Array.from({ length: 30 }, (_, line) => `Line ${line + 1}.`),
				...LINES,
			]);
			await answer(eli, id, LINK);
			await answer(eli, id, LONG);
			aMinuteApart(id);
			await open("/messages");
			await page
				.getByText(/^\d+ unread$/)
				.first()
				.waitFor();
			await shot("talk-1-unread");
			await page.getByRole("link", { name: new RegExp(ELI) }).click();
			await at(page, OPEN);
			await shot("talk-2-open");
			await inSight(page, /^This message goes on/);
			const earlier = page.getByRole("button", {
				name: "Load earlier messages",
			});
			await earlier.scrollIntoViewIfNeeded();
			const before = await topOf(page, "Line 8.");
			await earlier.click();
			await log(page).getByText("Line 1.", { exact: true }).waitFor();
			const moved = (await topOf(page, "Line 8.")) - before;
			must(Math.abs(moved) < 4, `earlier messages move the page by ${moved}`);
			await shot("talk-3-earlier");
			const input = field(page, ELI);
			await input.fill("First line");
			await input.press("Shift+Enter");
			await input.pressSequentially("second line");
			// Enter is a new line on a phone's keyboard.
			await (onPhone(page)
				? page.getByRole("button", { exact: true, name: "Send" }).click()
				: input.press("Enter"));
			await log(page).getByText("second line").waitFor();
			must((await input.inputValue()) === "", "the field keeps what was sent");
			await inSight(page, /second line$/);
			await shot("talk-4-sent");
			await input.fill(LONG);
			await inSight(page, /second line$/);
			await shot("talk-5-writing");
			await input.fill("a".repeat(1950));
			await page.getByText("50 characters left").waitFor();
			await shot("talk-6-nearly-full");
			await input.fill(LINK);
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await page.getByText("Sending…").waitFor({ state: "hidden" });
			await answer(eli, id, "Got it, thank you.");
			await log(page).getByText("Got it, thank you.").waitFor();
			await inSight(page, "Got it, thank you.");
			await shot("talk-7-answered");
			await page.goBack();
			await at(page, "/messages");
			await page.getByText("Got it, thank you.").waitFor();
			// What was read does not count as unread.
			await page.getByText("unread").first().waitFor({ state: "hidden" });
			await shot("talk-8-read");
		},
	},
	{
		as: "dee",
		// Who scrolled up to read is not pulled away (#342).
		name: "scrolled-up",
		play: async ({ open, page, shot, site }) => {
			startOver(site);
			const { dee, eli } = site.people;
			const lines = Array.from(
				{ length: 30 },
				(_, line) => `Line ${line + 1}.`
			);
			const id = await talk(eli, dee, lines);
			aMinuteApart(id);
			await open(`/messages/${id}`);
			await inSight(page, "Line 30.");
			await log(page)
				.getByText("Line 5.", { exact: true })
				.scrollIntoViewIfNeeded();
			const before = await topOf(page, "Line 5.");
			const stays = async (when) => {
				const moved = (await topOf(page, "Line 5.")) - before;
				must(Math.abs(moved) < 4, `${when} moves the page by ${moved}`);
			};
			await answer(eli, id, "One more thing.");
			await log(page).getByText("One more thing.").waitFor();
			await stays("a new message");
			await field(page, ELI).fill(LONG);
			await stays("a long text in the field");
			await shot("scrolled-up-1-left-alone");
			await field(page, ELI).fill("Back at the end.");
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await page.getByText("Sending…").waitFor({ state: "hidden" });
			await inSight(page, "Back at the end.");
			await shot("scrolled-up-2-sent");
		},
	},
	{
		as: "dee",
		// A page with a service worker sends past `route` in WebKit.
		context: { serviceWorkers: "block" },
		name: "not-sent",
		play: async ({ context, open, page, shot, site }) => {
			startOver(site);
			const id = await talk(site.people.eli, site.people.dee, LINES);
			await open(`/messages/${id}`);
			const sending = "**/api/messages/conversations/*/messages";
			await context.route(sending, (route) => route.abort());
			await field(page, ELI).fill("Does this one arrive?");
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await page.getByRole("button", { name: "Try again" }).waitFor();
			await clearOfAsk(page, "Send");
			await clearOfAsk(page, "Delete");
			await shot("not-sent-1");
			await context.unroute(sending);
			await page.getByRole("button", { name: "Try again" }).click();
			await page
				.getByRole("button", { name: "Try again" })
				.waitFor({ state: "hidden" });
			await page.getByText("Sending…").waitFor({ state: "hidden" });
			await log(page).getByText("Does this one arrive?").waitFor();
			await shot("not-sent-2-arrived");
			const starting = "**/api/messages/conversations";
			await context.route(starting, (route) => route.abort());
			await open("/people/gus-mill");
			await page.getByRole("button", { exact: true, name: "Message" }).click();
			const dialog = page.getByRole("dialog", { name: "Message Gus Mill" });
			await dialog.getByLabel("Your message").fill("Hello Gus.");
			const button = dialog.getByRole("button", { exact: true, name: "Send" });
			await button.click();
			await page.getByText("Not sent. Try again.").waitFor();
			await shot("not-sent-3-first");
			await context.unroute(starting);
			await button.click();
			await at(page, OPEN);
			await log(page).getByText("Hello Gus.").waitFor();
		},
	},
	...safety,
	...sending,
];
