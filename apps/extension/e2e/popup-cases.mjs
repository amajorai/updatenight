// More of the popup's part of extension.browser.mjs: typing while the
// connection drops, and opening what the search found.

import assert from "node:assert/strict";
import { it } from "node:test";
import { WEB } from "./ports.mjs";

const datePicker = {
	_id: "entry-date-picker",
	kind: "component",
	slug: "quiet-ui-date-picker",
	componentLibrarySlug: "quiet-ui",
	componentSlug: "date-picker",
	name: "Date Picker",
	tagline: "A calendar field.",
	categories: [],
	homepageUrl: `${WEB}/`,
	ogImage: null,
};

/** Signed in, with a page (`unlisted`) that is not saved yet. */
export function popupCases({ newestTabId, openPage, popup, state, unlisted }) {
	it("leaves the cursor in the note when the connection drops and returns", async () => {
		const target = await openPage(unlisted);
		const tab = await popup(await newestTabId());
		const note = tab.getByPlaceholder("Add a note, only you see it");
		await note.fill("");
		await note.click();
		await tab.keyboard.type("one");
		try {
			await tab.context().setOffline(true);
			await tab.getByText("You are offline").waitFor();
			await tab.keyboard.type(" two");
		} finally {
			await tab.context().setOffline(false);
		}
		await tab.getByText("You are offline").waitFor({ state: "detached" });
		await tab.keyboard.type(" three");
		assert.equal(await note.inputValue(), "one two three");
		await tab.close();
		await target.close();
	});

	it("opens a component from the search under its library", async () => {
		state.found = [datePicker];
		const tab = await popup();
		await tab.getByRole("navigation", { name: "Sections" }).getByRole("button", { exact: true, name: "Search" }).click();
		const field = tab.getByPlaceholder("Search tools, skills and MCPs");
		await field.fill("calendar");
		await field.press("Enter");
		const opened = tab.context().waitForEvent("page");
		await tab.getByText("Date Picker").click();
		const entryPage = await opened;
		await entryPage.waitForURL(`${WEB}/libraries/quiet-ui/date-picker`);
		state.found = undefined;
		await entryPage.close();
		await tab.close();
	});
}
