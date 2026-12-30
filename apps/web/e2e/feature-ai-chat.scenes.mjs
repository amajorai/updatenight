// The AI chat in its panel (on a phone, its sheet): pictures in a question
// (#233), the page it is asked from (#239), and what goes wrong on the way.
// There is no other page for it: /ai opens the same panel.

import {
	DAMAGED,
	HUGE,
	MODEL,
	SMALL,
	startModel,
	stopped,
	TALL,
	TEXT,
	WIDE,
} from "./feature-ai-chat.outside.mjs";
import { watchCopies } from "./page-clipboard.mjs";
import { mongo } from "./real-site.stack.mjs";

export const switches = {
	CHAT_IMAGES_BUCKET: "made-up-private",
	CHAT_IMAGES_ENABLED: "true",
	OPENCODE_API_KEY: "made-up-for-the-test",
	OPENCODE_BASE_URL: `${MODEL}/v1`,
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_SECRET_ACCESS_KEY: "made-up",
};

export const prepare = () => startModel();

const panel = (page) =>
	page.getByRole("dialog", { exact: true, name: "Ask Update Night" });
const button = (page, name) =>
	panel(page).getByRole("button", { exact: true, name });
const tab = (page, name) =>
	panel(page).getByRole("link", { exact: true, name });
const field = (page) => panel(page).getByLabel("Message Update Night");
const chip = (page) => panel(page).getByTestId("agent-page-chip");
const said = (page, words) => panel(page).getByText(words).last();
const REMOVE = /^Remove picture \d$/;
const TOOL_LINK = /Harbour tool 1/;
const thumbs = (page) => button(page, REMOVE);
const isPhone = (view) => view.width < 500;

/** A question of the free plan counts; the test asks more than a person. */
const newWeek = () =>
	mongo(
		"db.organization.updateMany({}, { $set: { chatWeekUsed: 0, chatWindowUsed: 0 } })"
	);

async function openPanel(page) {
	await page.getByTestId("agent-launcher").click();
	await field(page).waitFor();
}

/** Enter on a computer, the button on a phone. */
async function ask(page, view, words) {
	await field(page).fill(words);
	if (isPhone(view)) {
		await button(page, "Send").click();
	} else {
		await field(page).press("Enter");
	}
}

/** The answer is over: Stop is Send again. */
const over = (page) => button(page, "Send").waitFor();

const add = (page, ...files) =>
	panel(page).getByLabel("Pictures to add").setInputFiles(files);

const paste = (page, file) =>
	field(page).evaluate(
		(node, { base64, name, type }) => {
			const bytes = Uint8Array.from(atob(base64), (one) => one.charCodeAt(0));
			const clipboardData = new DataTransfer();
			clipboardData.items.add(new File([bytes], name, { type }));
			node.dispatchEvent(
				new ClipboardEvent("paste", {
					bubbles: true,
					cancelable: true,
					clipboardData,
				})
			);
		},
		{
			base64: file.buffer.toString("base64"),
			name: file.name,
			type: file.mimeType,
		}
	);

/** Waits until every picture is up and there are `count` of them. */
async function uploaded(page, count) {
	await thumbs(page)
		.nth(count - 1)
		.waitFor();
	await panel(page)
		.locator("li[aria-busy=true]")
		.first()
		.waitFor({ state: "hidden" });
	const now = await thumbs(page).count();
	if (now !== count) {
		throw new Error(`${now} pictures wait, not ${count}`);
	}
}

async function closePanel(page, view) {
	if (isPhone(view)) {
		await page.goBack();
	} else {
		await field(page).press("Escape");
	}
	await panel(page).waitFor({ state: "hidden" });
}

function must(right, words) {
	if (!right) {
		throw new Error(words);
	}
}

/** Whether these words stand in the part of the chat that shows. */
const inSight = (page, words) =>
	panel(page)
		.locator(".an-message-list")
		.evaluate((list, text) => {
			const one = [...list.querySelectorAll("*")].findLast((node) =>
				node.textContent.includes(text)
			);
			const { bottom, top } = one.getBoundingClientRect();
			const room = list.getBoundingClientRect();
			return top >= room.top - 1 && bottom <= room.bottom + 1;
		}, words);

/** Selects the first long line of the page's own text. */
const selectText = (page) =>
	page.evaluate(() => {
		const all = [...document.querySelectorAll("main p")];
		const text = all.find((one) => one.innerText.length > 50);
		getSelection().selectAllChildren(text);
		return text.innerText.slice(0, 15);
	});

export const scenes = [
	{
		as: "blank",
		name: "empty",
		play: async ({ open, page, shot, view }) => {
			await open("/ai");
			await field(page).waitFor();
			must(!page.url().includes("agent="), "the address keeps ?agent=open");
			await shot("empty-1-chat");
			await tab(page, "History").click();
			await panel(page).getByTestId("agent-history-empty").waitFor();
			await shot("empty-2-history");
			await tab(page, "Activity").click();
			await shot("empty-3-activity");
			await button(page, "Agent settings").click();
			await shot("empty-4-settings");
			await page.keyboard.press("Escape");
			await page.waitForTimeout(400);
			must(await panel(page).isVisible(), "Escape in the settings closes both");
			await tab(page, "Chat").click();
			await closePanel(page, view);
			await shot("empty-5-closed");
			await open("/");
			await page.evaluate(() => window.dispatchEvent(new Event("offline")));
			await page.locator("[data-sonner-toast]").first().waitFor();
			await page.waitForTimeout(600);
			// A trial click fails when the message lies on the button.
			await page.getByTestId("agent-launcher").click({ trial: true });
			await shot("empty-6-message-above-the-button");
		},
	},
	{
		as: "ada",
		name: "page",
		play: async ({ open, page, shot, site, view }) => {
			newWeek();
			const tool = `/tools/${site.catalog.entries.tool.slug}`;
			await open(tool);
			await openPanel(page);
			await chip(page).getByText("Harbour tool 1").waitFor();
			await shot("page-1-tool");
			await ask(page, view, "What is this PAGE about?");
			await said(page, `You are on ${tool}. It says: Harbour tool 1`).waitFor();
			await over(page);
			must(
				(await inSight(page, "What is this PAGE about?")) &&
					(await inSight(page, "It says: Harbour tool 1")),
				"the question or its answer is out of sight"
			);
			must(
				isPhone(view) ||
					(await field(page).evaluate((one) => one === document.activeElement)),
				"the first question takes the cursor out of the field"
			);
			await shot("page-2-tool-answer");
			await button(page, "Ask without this page").click();
			await button(page, "Add this page").waitFor();
			await shot("page-3-off");
			await ask(page, view, "And without it, which PAGE?");
			await said(page, "I was not told which page you are on.").waitFor();
			await over(page);
			must(
				(await panel(page).getByText("Asked on").count()) === 1,
				"a question without the page names one"
			);
			await shot("page-4-off-answer");
			await button(page, "Add this page").click();
			await chip(page).waitFor();

			await open(`/news/${site.news}`);
			const quote = await selectText(page);
			await page.waitForTimeout(400);
			await openPanel(page);
			await said(page, "I was not told which page you are on.").waitFor();
			await chip(page).getByText("Made-up story 1").waitFor();
			await button(page, "Quote selected text").click();
			await button(page, "Remove the quote").waitFor();
			await shot("page-5-story-quote");
			await ask(page, view, "What does this PAGE say?");
			await said(page, `You are on /news/${site.news}`).waitFor();
			await over(page);
			await panel(page).locator("blockquote", { hasText: quote }).waitFor();
			await shot("page-6-story-answer");

			await open(`/posts/${site.post}`);
			await openPanel(page);
			await shot("page-7-post");
			await ask(page, view, "Who wrote this PAGE?");
			await said(page, `You are on /posts/${site.post}`).waitFor();
			await said(page, "Shipped a log reader today.").waitFor();
			await over(page);
			await shot("page-8-post-answer");
			// The question links to the page it was asked on.
			await panel(page).getByRole("link", { name: TOOL_LINK }).click();
			await page.waitForURL(`**${tool}`);
			await chip(page).getByText("Harbour tool 1").waitFor();
			await shot("page-9-back-on-the-tool");
		},
	},
	{
		as: "ada",
		expected: ["/api/agent/pictures?chat=", "/api/agent/pictures?chat"],
		name: "pictures",
		play: async ({ open, page, shot, stamp, view }) => {
			newWeek();
			await open("/");
			await openPanel(page);
			await button(page, "Add pictures").waitFor();
			await add(page, WIDE, TALL);
			await uploaded(page, 2);
			await shot("pictures-1-two");
			await paste(page, SMALL);
			await uploaded(page, 3);
			await button(page, "Remove picture 2").click();
			await uploaded(page, 2);
			await add(page, WIDE, TALL, SMALL);
			await uploaded(page, 4);
			await panel(page)
				.getByText("A message holds up to 4 pictures.")
				.waitFor();
			await shot("pictures-2-too-many");
			for (const left of [3, 2]) {
				await button(page, "Remove picture 1").click();
				await uploaded(page, left);
			}
			await add(page, TEXT);
			await panel(page).getByText("Only JPEG, PNG, WebP or GIF").waitFor();
			await shot("pictures-3-wrong-type");
			await add(page, HUGE, DAMAGED);
			await uploaded(page, 4);
			await panel(page).getByText("is over 8 MB.").waitFor();
			await panel(page).getByText("damaged.png could not be used.").waitFor();
			await shot("pictures-4-too-big-and-damaged");
			await button(page, "Remove picture 4").click();
			await button(page, "Remove picture 3").click();
			await uploaded(page, 2);
			await ask(page, view, `What do you see? ${stamp}`);
			await said(page, "I can see 2 of your pictures.").waitFor();
			await over(page);
			await panel(page)
				.getByRole("button", { name: "Open your picture 2 of 2" })
				.waitFor();
			await shot("pictures-5-answer");
			await panel(page)
				.getByRole("button", { name: "Open your picture 1 of 2" })
				.click();
			const viewer = page.locator(".un-lb-content");
			await viewer.waitFor();
			await shot("pictures-6-viewer");
			await viewer.getByRole("button", { name: "Close" }).click();
			await viewer.waitFor({ state: "hidden" });
			must(await panel(page).isVisible(), "the viewer closes the chat too");
			// Only a picture, no words.
			await add(page, TALL);
			await uploaded(page, 1);
			await button(page, "Send").click();
			await said(page, "I can see 1 of your pictures.").waitFor();
			await over(page);
			await shot("pictures-7-alone");
			await page.reload();
			await openPanel(page);
			await said(page, "I can see 1 of your pictures.").waitFor();
			await shot("pictures-8-after-reload");
		},
	},
	{
		as: "ada",
		name: "long",
		play: async ({ open, page, shot, view }) => {
			newWeek();
			await open("/");
			await openPanel(page);
			const question = `Compare them in a LONG answer. ${"I read long logs every day and want to know what went wrong. ".repeat(6)}See https://example.com/${"a-long-address-".repeat(8)}`;
			await field(page).fill(question);
			await shot("long-1-question");
			await ask(page, view, question);
			await said(page, "What to look at").waitFor();
			must(
				await inSight(page, "What to look at"),
				"the answer is out of sight"
			);
			must(
				(await panel(page).getByText("THE END").count()) === 0,
				"the answer comes in one piece, not word by word"
			);
			await shot("long-2-while-it-writes");
			await said(page, "THE END").waitFor();
			await over(page);
			await shot("long-3-end");
			const list = panel(page).locator(".an-message-list");
			for (const [name, part] of [
				["long-4-code", "pre"],
				["long-5-table", "table"],
			]) {
				await list.locator(part).last().scrollIntoViewIfNeeded();
				await shot(name);
			}
			const wide = await list.evaluate(
				(one) => one.scrollWidth - one.clientWidth
			);
			must(wide <= 1, `the chat is ${wide}px too wide`);
			await list.evaluate((one) => one.scrollTo(0, 0));
			await shot("long-6-top");
		},
	},
	{
		as: "ada",
		name: "stop",
		play: async ({ open, page, shot, stamp, view }) => {
			newWeek();
			await open("/");
			await openPanel(page);
			await ask(page, view, `A SLOW one, ${stamp}`);
			await said(page, "One more line of a slow answer.").waitFor();
			await page.waitForTimeout(6000);
			await shot("stop-1-writing");
			// Whoever reads back stays where they are while it goes on.
			const list = panel(page).locator(".an-message-list");
			await list.evaluate((one) => one.scrollTo(0, 0));
			await page.waitForTimeout(1500);
			const moved = await list.evaluate((one) => one.scrollTop);
			must(moved <= 1, `the text runs ${moved}px away from its reader`);
			await button(page, "Stop").click();
			await over(page);
			await page.waitForTimeout(3000);
			must(
				stopped.some((one) => one.includes(`SLOW one, ${stamp}`)),
				"Stop did not reach the model"
			);
			await shot("stop-2-stopped");
			await ask(page, view, `A SILENT one, ${stamp}`);
			await button(page, "Stop").waitFor();
			await shot("stop-3-waiting");
			await button(page, "Stop").click();
			await over(page);
			await shot("stop-4-stopped-before-a-word");
			must(
				!(await panel(page).getByText("Processing").isVisible()),
				"it still says Processing after Stop"
			);
			await ask(page, view, "Does it still work?");
			await said(page, "Yes, that works.").waitFor();
			await over(page);
			await shot("stop-5-next-question");
		},
	},
	{
		as: "ada",
		expected: ["/api/ai-chat answered 429"],
		name: "failed",
		play: async ({ open, page, shot, stamp, view }) => {
			newWeek();
			await open("/");
			await openPanel(page);
			await ask(page, view, `A BROKEN one, ${stamp}`);
			await said(page, "Request failed").waitFor();
			await shot("failed-1-no-answer");
			await button(page, "Retry").click();
			await said(page, "Yes, that works.").waitFor();
			await over(page);
			await shot("failed-2-after-retry");
			await ask(page, view, `One that breaks HALFWAY, ${stamp}`);
			await said(page, "Request failed").waitFor();
			await shot("failed-3-halfway");
			mongo(
				"db.organization.updateMany({}, { $set: { chatWeekUsed: 100000, chatWindowUsed: 100000 } })"
			);
			await ask(page, view, "One more?");
			await said(page, "Request failed").waitFor();
			await over(page);
			await shot("failed-4-no-questions-left");
			newWeek();
		},
	},
	{
		as: "ada",
		name: "copy",
		play: async ({ context, open, page, shot, view }) => {
			newWeek();
			await watchCopies({ context, page, refused: true });
			await open("/");
			await openPanel(page);
			await ask(page, view, "Does it still work?");
			await said(page, "Yes, that works.").waitFor();
			await over(page);
			await said(page, "Yes, that works.").hover();
			const copy = button(page, "Copy").last();
			await copy.click();
			await page.getByText("Could not copy. Select this text").waitFor();
			must((await button(page, "Copied").count()) === 0, "a tick for no copy");
			await shot("copy-1-refused");
			await page.evaluate(() => {
				window.copyRefused = false;
			});
			await copy.click();
			await button(page, "Copied").waitFor();
			const copies = await page.evaluate(() => window.copies);
			must(copies.at(-1).text.includes("Yes, that works."), "another text");
			await shot("copy-2-copied");
		},
	},
	{
		as: "ada",
		name: "history",
		play: async ({ open, page, shot, stamp, view }) => {
			newWeek();
			await open("/");
			await openPanel(page);
			await add(page, WIDE);
			await uploaded(page, 1);
			const first = `Keep this chat, ${stamp}, with a name that does not fit in one line`;
			await ask(page, view, first);
			await said(page, "I can see 1 of your pictures.").waitFor();
			await over(page);
			await button(page, "New chat").click();
			await said(page, "What can I do for you?").waitFor();
			await ask(page, view, `A second chat, ${stamp}`);
			await said(page, "Yes, that works.").waitFor();
			await over(page);
			// Half a question waits while they look something up.
			await field(page).fill("Half a question");
			await tab(page, "History").click();
			const row = panel(page).getByRole("button", {
				name: new RegExp(`^Keep this chat, ${stamp}`),
			});
			await row.waitFor();
			await shot("history-1-list");
			await tab(page, "Chat").click();
			must(
				(await field(page).inputValue()) === "Half a question",
				"the half question is gone after a look at the history"
			);
			await tab(page, "History").click();
			await row.click();
			await said(page, "I can see 1 of your pictures.").waitFor();
			await panel(page).getByText("Asked on").waitFor();
			await shot("history-2-old-chat");
			await ask(page, view, "Can we go on?");
			await said(page, "Yes, that works.").waitFor();
			await over(page);
			await tab(page, "History").click();
			await button(page, new RegExp(`^Rename A second chat, ${stamp}`)).click();
			await shot("history-3-rename");
			await panel(page).getByLabel("Chat name").fill(`Renamed ${stamp}`);
			await button(page, "Save").click();
			await button(page, `Delete Renamed ${stamp}`).click();
			await shot("history-4-delete");
			await button(page, "Delete").click();
			await button(page, `Delete Renamed ${stamp}`).waitFor({
				state: "hidden",
			});
			await shot("history-5-deleted");
		},
	},
];
