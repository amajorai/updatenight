// Long articles (#131): written with every button, kept as a draft, read,
// answered, changed and deleted.

import { randomUUID } from "node:crypto";
import { PICTURES } from "./feature-articles.outside.mjs";

const newId = () => randomUUID().replaceAll("-", "").slice(0, 24);
const WIDE_ROW = `| ${"a column with words | ".repeat(9)}`;
const LONG_TEXT = `The first words of a very long article.

![A tall picture](${PICTURES}/tall.png)

![A picture that is gone](${PICTURES}/gone.png)

## A heading that is long enough to need a second line on a phone

\`\`\`ts
const answer = await agent.run("${"a line of code that is much wider than the page ".repeat(4)}");
\`\`\`

${WIDE_ROW}
| ${"--- | ".repeat(9)}
${WIDE_ROW}

> A quote.

1. One
2. Two

### Small heading

${"https://log-lantern.example/a/very/long/address/".repeat(6)}

${"Words that fill a page and wrap when the column narrows. ".repeat(300)}`;

/** One long article and one with a cover that is gone. */
export async function prepare({ people }) {
	const publish = async (title, cover, markdown) => {
		const id = newId();
		await people.ada.call("POST", `/community/articles/${id}/publish`, {
			cover,
			markdown,
			title,
		});
		return id;
	};
	return {
		gone: await publish(
			"Its cover is gone",
			`${PICTURES}/gone.png`,
			"Short and without a cover."
		),
		long: await publish(
			`How we read ${"very ".repeat(18)}long logs`,
			`${PICTURES}/cover.png`,
			LONG_TEXT
		),
	};
}

const TITLE = "Title";
const TEXT = "Text of the article";

/** Two saves are up to 31 seconds apart. */
const saved = (page) =>
	page.getByText("Draft saved").waitFor({ timeout: 45_000 });

export const scenes = [
	{
		as: "ada",
		name: "write",
		play: async ({ open, page, shot, stamp, view }) => {
			await open("/articles/new");
			await shot("1-empty");
			await page.getByRole("button", { exact: true, name: "Publish" }).click();
			await page.getByText("Give the article a title first.").waitFor();
			await shot("2-no-title");
			const title = page.getByLabel(TITLE, { exact: true });
			const text = page.getByLabel(TEXT);
			await title.fill(`Reading logs, ${stamp}`);
			await page.getByRole("button", { exact: true, name: "Publish" }).click();
			await page.getByText("Write the article first.").waitFor();
			await title.press("Enter");
			await text.pressSequentially("The first words. ");
			const tool = (name) =>
				page
					.getByRole("toolbar", { name: "Text tools" })
					.getByRole("button", { exact: true, name });
			for (const name of ["Bold", "Italic"]) {
				await tool(name).click();
				await page.keyboard.type(name.toLowerCase());
				await text.press("End");
				await page.keyboard.type(" ");
			}
			for (const name of [
				"Heading",
				"Small heading",
				"Bulleted list",
				"Numbered list",
				"Quote",
				"Code",
			]) {
				await text.press("Control+End");
				await page.keyboard.type(`\n\n${name} words`);
				await tool(name).click();
			}
			await text.press("Control+End");
			await page.keyboard.type("\n\n");
			await tool("Link").click();
			const dialog = page.getByRole("dialog");
			await dialog.getByLabel("Address").fill("nothing");
			await dialog.getByRole("button", { name: "Add link" }).click();
			await page.getByText("That is not a web address.").waitFor();
			await shot("3-link");
			await dialog.getByLabel("Address").fill("https://example.com/docs");
			await dialog.getByLabel("Text to show").fill("the docs");
			await dialog.getByRole("button", { name: "Add link" }).click();
			await dialog.waitFor({ state: "hidden" });
			await text.press("Control+End");
			await page.keyboard.type("\n\n");
			await tool("Picture").click();
			await dialog
				.getByLabel("Link of the picture")
				.fill(`${PICTURES}/tall.png`);
			await dialog.getByLabel("What the picture shows").fill("A tall picture");
			await shot("4-picture");
			await dialog.getByRole("button", { name: "Add picture" }).click();
			await dialog.waitFor({ state: "hidden" });
			await page.getByRole("button", { name: "Add a cover" }).click();
			await dialog
				.getByLabel("Link of the picture")
				.fill(`${PICTURES}/cover.png`);
			await dialog.getByRole("button", { name: "Use as cover" }).click();
			await page.getByRole("button", { name: "Remove cover" }).waitFor();
			await saved(page);
			await page.waitForURL(/\/articles\/[a-f\d]{24}\/edit/);
			const written = await text.inputValue();
			for (const words of [
				"**bold**",
				"*italic*",
				"## Heading words",
				"### Small heading words",
				"- Bulleted list words",
				"1. Numbered list words",
				"> Quote words",
				"```",
				"[the docs](https://example.com/docs)",
				"![A tall picture](",
			]) {
				if (!written.includes(words)) {
					throw new Error(`no ${words} in:\n${written}`);
				}
			}
			await shot("5-written", { fullPage: true });
			await page.getByRole("button", { name: "Preview" }).click();
			await shot("6-preview", { fullPage: true });
			await page.getByRole("button", { name: "Back to writing" }).click();
			await page.getByRole("button", { name: "More for this article" }).click();
			await page.getByText("Your article drafts").waitFor();
			await shot("7-menu");
			await page.keyboard.press("Escape");
			await page.getByText("Your article drafts").waitFor({ state: "hidden" });
			// A phone's sheet takes its Back step off the history.
			await page.waitForTimeout(500);
			await page.reload();
			await text.waitFor();
			if ((await text.inputValue()) !== written) {
				throw new Error("the draft is not the same after a reload");
			}
			await page.getByRole("button", { exact: true, name: "Publish" }).click();
			await page.waitForURL(/\/articles\/[a-f\d]{24}$/);
			await page
				.getByRole("heading", { level: 1, name: `Reading logs, ${stamp}` })
				.waitFor();
			await shot("8-published", { fullPage: view.width < 500 });
			await page.getByRole("link", { exact: true, name: "Edit" }).click();
			await title.fill(`Reading logs again, ${stamp}`);
			await page.getByRole("button", { exact: true, name: "Update" }).click();
			await page
				.getByRole("heading", { name: `Reading logs again, ${stamp}` })
				.waitFor();
			await page.getByText("Edited").first().waitFor();
			await page
				.getByRole("button", { name: "More for Ada Lantern's article" })
				.click();
			await shot("9-post-menu");
			await page.getByText("Delete article", { exact: true }).click();
			await shot("10-delete");
			await page
				.getByRole("alertdialog")
				.or(page.getByRole("dialog"))
				.last()
				.getByRole("button", { name: /delete/i })
				.click();
			await page.waitForURL((url) => !url.pathname.startsWith("/articles/"));
		},
	},
	{
		as: "ada",
		name: "lost-connection",
		play: async ({ context, open, page, shot, stamp }) => {
			await open("/articles/drafts");
			await page.locator("a[href='/articles/new']:visible").first().click();
			await page.waitForURL(/\/articles\/new/);
			await page.getByLabel(TITLE, { exact: true }).fill(`Offline, ${stamp}`);
			await saved(page);
			await context.setOffline(true);
			await page.getByLabel(TEXT).fill("Written without a connection.");
			await page.getByLabel(TEXT).press("Control+s");
			await page.getByText("Not saved", { exact: true }).waitFor();
			await shot("1-offline");
			await context.setOffline(false);
			await page.getByLabel(TEXT).press("Control+s");
			await saved(page);
			// Typed and left at once: the words are in the draft.
			await page.getByLabel(TEXT).fill("The last words before leaving.");
			await page.getByRole("button", { name: /back/i }).first().click();
			await page.waitForURL(/\/articles\/drafts$/);
			await open("/articles/drafts");
			const row = page.getByRole("link", { name: `Offline, ${stamp}` });
			await row.waitFor();
			await shot("2-drafts");
			await row.click();
			await page.getByLabel(TEXT).waitFor();
			const words = await page.getByLabel(TEXT).inputValue();
			if (words !== "The last words before leaving.") {
				throw new Error(`the draft says: ${words}`);
			}
			await open("/articles/drafts");
			await page
				.getByRole("button", { name: `Delete the draft Offline, ${stamp}` })
				.click();
			await shot("3-delete");
			await page
				.getByRole("button", { exact: true, name: "Delete draft" })
				.click();
			await page.getByText("Draft deleted").waitFor();
			await row.waitFor({ state: "detached" });
		},
		// The page says so itself; a browser also logs the failed request.
		expected: ["ERR_INTERNET_DISCONNECTED", "offline"],
	},
	{
		as: "ada",
		name: "two-tabs",
		play: async ({ context, open, page, shot, stamp }) => {
			await open("/articles/new");
			await page.getByLabel(TITLE, { exact: true }).fill(`Twice, ${stamp}`);
			await page.getByLabel(TEXT).fill("The first words.");
			await page.getByLabel(TEXT).press("Control+s");
			await saved(page);
			await page.waitForURL(/\/articles\/[a-f\d]{24}\/edit/);
			const other = await context.newPage();
			await other.goto(page.url());
			await other.getByLabel(TEXT).fill("Written in the other tab.");
			await other.getByLabel(TEXT).press("Control+s");
			await saved(other);
			await page.getByLabel(TEXT).fill("Written in the old tab.");
			await page.getByLabel(TEXT).press("Control+s");
			const ask = page.getByText("There is a newer version of this article");
			await ask.waitFor();
			await shot("1-which-one");
			await page.getByRole("button", { name: "Use the newer version" }).click();
			await ask.waitFor({ state: "detached" });
			const taken = await page.getByLabel(TEXT).inputValue();
			if (taken !== "Written in the other tab.") {
				throw new Error(`the old tab says: ${taken}`);
			}
			await other.getByLabel(TEXT).fill("Changed there again.");
			await other.getByLabel(TEXT).press("Control+s");
			await other.getByText("Draft saved").waitFor();
			await other.close();
			await page.getByLabel(TEXT).fill("These words stay.");
			await page.getByLabel(TEXT).press("Control+s");
			await page.getByRole("button", { name: "Keep the words here" }).click();
			await saved(page);
			await page.reload();
			await page.getByLabel(TEXT).waitFor();
			const words = await page.getByLabel(TEXT).inputValue();
			if (words !== "These words stay.") {
				throw new Error(`the draft says: ${words}`);
			}
			await page.getByRole("button", { name: "More for this article" }).click();
			await page.getByText("Delete draft").click();
			await page
				.getByRole("button", { exact: true, name: "Delete draft" })
				.last()
				.click();
			await page.getByText("Draft deleted").waitFor();
		},
		expected: ["answered 409", "status of 409"],
	},
	{
		as: "bo",
		name: "read",
		play: async ({ open, page, shot, site, stamp, view }) => {
			await open(`/articles/${site.articles.long}`);
			await shot("1-top");
			await shot("2-whole", { fullPage: true });
			await page.getByRole("button", { name: /like/i }).first().click();
			await page.getByText("Reply to @ada").last().click();
			const reply = page.locator("[contenteditable=true]").last();
			await reply.click();
			await reply.pressSequentially(`Good to know, ${stamp}`);
			await shot("3-reply");
			await page
				.getByRole("button", { exact: true, name: "Reply" })
				.last()
				.click();
			await page.getByText(`Good to know, ${stamp}`).first().waitFor();
			await shot("4-replied");
			await open(`/articles/${site.articles.gone}`);
			await shot("5-no-cover");
			await open("/people/ada?tab=articles");
			await shot("6-profile", { fullPage: view.width < 500 });
			await open("/articles/ffffffffffffffffffffffff");
			await shot("7-not-there");
		},
		expected: ["ffffffffffffffffffffffff"],
	},
	{
		as: "blank",
		name: "no-drafts",
		play: async ({ open, page, shot }) => {
			await open("/articles/drafts");
			await page.getByText("No article drafts").waitFor();
			// It comes with the page, so nothing moves when it arrives.
			const sent = await page.request.get(page.url());
			if (!(await sent.text()).includes("No article drafts")) {
				throw new Error("the drafts do not come with the page");
			}
			await shot("no-drafts");
			await open("/articles/new");
			await page.getByLabel(TITLE, { exact: true }).fill("No profile yet");
			await page.getByLabel(TEXT).fill("Words.");
			await page.getByRole("button", { exact: true, name: "Publish" }).click();
			await page
				.getByRole("alert")
				.filter({ hasText: /profile/i })
				.waitFor();
			await shot("no-profile");
			await page.getByRole("button", { name: "More for this article" }).click();
			await page.getByText("Delete draft").click();
			await page
				.getByRole("button", { exact: true, name: "Delete draft" })
				.last()
				.click();
			// Back at the list it came from.
			await page.getByText("No article drafts").waitFor();
		},
		expected: ["answered 409", "answered 403"],
	},
	{
		name: "visitor",
		play: async ({ open, page, shot, site }) => {
			await open(`/articles/${site.articles.long}`);
			await shot("visitor");
			await page.goto(
				`${new URL(page.url()).origin}/og/post/${site.articles.long}`
			);
			await page.waitForTimeout(500);
			await shot("share-picture");
		},
	},
];
