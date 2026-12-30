// The part of feature-messages.scenes.mjs about a bad connection: a message
// that is still on its way when the page is left, and an answer that is lost.

import { startOver, talk } from "./feature-messages.people.mjs";
import {
	at,
	ELI,
	field,
	LINES,
	log,
	must,
	OPEN,
} from "./feature-messages.steps.mjs";

const START = "**/api/messages/conversations";
const SEND = "**/api/messages/conversations/*/messages";
const CONTACT = "**/api/messages/with/*";

/** These words are in the conversation once, not twice and not gone. */
async function once(page, words) {
	const found = log(page).getByText(words, { exact: true });
	await found.first().waitFor();
	const count = await found.count();
	must(count === 1, `"${words}" is there ${count} times`);
}

/** The API gets the request; its answer never arrives. */
const loseAnswer = async (route) => {
	await route.fetch();
	await route.abort();
};

async function writeToGus({ open, page }, words) {
	await open("/people/gus-mill");
	await page.getByRole("button", { exact: true, name: "Message" }).click();
	const dialog = page.getByRole("dialog", { name: "Message Gus Mill" });
	await dialog.getByLabel("Your message").fill(words);
	return dialog;
}

const send = (inside) =>
	inside.getByRole("button", { exact: true, name: "Send" }).click();

// The service worker sends past `route` in WebKit.
const NO_WORKER = { serviceWorkers: "block" };

export const scenes = [
	{
		as: "dee",
		context: NO_WORKER,
		name: "leave-while-sending",
		play: async ({ context, open, page, shot, site }) => {
			startOver(site);
			const { dee, eli } = site.people;
			const id = await talk(eli, dee, LINES);
			await open(`/messages/${id}`);
			const asked = [];
			const { promise: slow, resolve: goOn } = Promise.withResolvers();
			await context.route(SEND, async (route) => {
				asked.push(route.request().postDataJSON().body);
				await slow;
				await route.continue();
			});
			await field(page, ELI).fill("This one is slow.");
			await send(page);
			await page.getByText("Sending…").waitFor();
			await page.getByRole("link", { name: "Back to messages" }).click();
			await at(page, "/messages");
			await page.getByRole("link", { name: new RegExp(ELI) }).click();
			await at(page, OPEN);
			await once(page, "This one is slow.");
			await field(page, ELI).fill("This one is second.");
			await send(page);
			await once(page, "This one is second.");
			await page.waitForTimeout(500);
			must(asked.length === 1, `sent before its turn: ${asked.join(" | ")}`);
			await shot("leave-while-sending-1-waiting");
			goOn();
			await page.getByText("Sending…").first().waitFor({ state: "hidden" });
			await once(page, "This one is slow.");
			await once(page, "This one is second.");
			await shot("leave-while-sending-2-sent");
			const { messages } = await dee.call(
				"GET",
				`/messages/conversations/${id}`
			);
			const last = messages.slice(-2).map((message) => message.body);
			must(
				last.join() === "This one is slow.,This one is second.",
				`they arrived as ${last.join(" | ")}`
			);
		},
	},
	{
		as: "dee",
		context: NO_WORKER,
		// The changed text is refused: the first one waits for an answer.
		expected: ["/api/messages/conversations answered 409"],
		name: "answer-lost",
		play: async ({ context, open, page, shot, site }) => {
			startOver(site);
			let dialog = await writeToGus({ open, page }, "Hello Gus, it is me.");
			await context.route(START, loseAnswer);
			await send(dialog);
			await at(page, OPEN);
			await once(page, "Hello Gus, it is me.");
			await shot("answer-lost-1-opened");
			await context.unroute(START);

			startOver(site);
			dialog = await writeToGus({ open, page }, "Hello Gus, once more.");
			await context.route(START, loseAnswer);
			await context.route(CONTACT, (route) => route.abort());
			await send(dialog);
			await page.getByText("No answer, so it may have been sent.").waitFor();
			await shot("answer-lost-2-unknown");
			await context.unroute(START);
			await context.unroute(CONTACT);
			await dialog.getByLabel("Your message").fill("Another text, not lost.");
			await send(dialog);
			await at(page, OPEN);
			await once(page, "Hello Gus, once more.");
			await once(page, "Another text, not lost.");
			await page
				.getByText("You can write again once your request is accepted.")
				.waitFor();
			// What was said before it opened is not true anymore.
			await page
				.getByText("No answer, so it may have been sent.")
				.waitFor({ state: "hidden", timeout: 2000 });
			await shot("answer-lost-3-both");
		},
	},
];
