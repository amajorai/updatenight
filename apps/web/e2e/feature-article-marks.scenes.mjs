// The short text of an article shows what was typed: a star or an underscore
// with a space on both sides is no styling (#555).

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const TITLE = "What a berth costs";
const TEXT =
	"Price 5 * 3 and 2 * 4, the key max_open_files and a _ b, with **bold** and *italic* words.";
const SHOWN =
	"Price 5 * 3 and 2 * 4, the key max_open_files and a _ b, with bold and italic words.";

/** One article with marks that are text and marks that are styling. */
export async function prepare({ people }) {
	const id = randomUUID().replaceAll("-", "").slice(0, 24);
	await people.ada.call("POST", `/community/articles/${id}/publish`, {
		cover: null,
		markdown: TEXT,
		title: TITLE,
	});
	return { id };
}

export const scenes = [
	{
		as: "bo",
		name: "short-text",
		play: async ({ open, page, shot }) => {
			await open("/?sort=recent");
			const card = page.locator("main").getByText(SHOWN).first();
			await card.waitFor();
			await card.scrollIntoViewIfNeeded();
			await shot("1-in-the-feed");
			await page.locator("main").getByText(TITLE).first().click();
			await page.waitForURL(/\/articles\//);
			await page.locator("main").getByText("Price 5 * 3 and 2 * 4").waitFor();
			await shot("2-article");
			const about = await page
				.locator('meta[name="description"]')
				.first()
				.getAttribute("content");
			assert.equal(about, SHOWN);
		},
	},
];
