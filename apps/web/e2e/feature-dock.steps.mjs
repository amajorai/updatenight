// What a person does with the floating composer, for the scenes of the
// composer itself and of the photos in posts.

/** The dock of the feed, and of every page where it writes replies. */
export const FEED = "#compose";
export const REPLY = "#reply";

/** What an open dock ends with: a box to write in, or the way to sign in. */
const BOX =
	":is([contenteditable=true], textarea, input, [role=tabpanel] a):visible";

/** Presses the resting pill until the dock is open. */
export async function openDock(page, dockId = FEED) {
	const dock = page.locator(dockId);
	const pill = dock.getByRole("button").first();
	await pill.waitFor();
	// A press before the page is live does nothing.
	for (let tries = 0; tries < 30; tries++) {
		if (await dock.getByRole("tab").count()) {
			// The dock grows once more when the box to write in is there.
			await dock.locator(BOX).first().waitFor();
			return dock;
		}
		await pill.click({ timeout: 5000 }).catch(() => null);
		await page.waitForTimeout(300);
	}
	throw new Error(`${dockId} did not open`);
}

export const editorOf = (dock) => dock.locator("[contenteditable=true]");

/** Opens the dock and types into it. */
export async function write(page, words, dockId = FEED) {
	const dock = await openDock(page, dockId);
	await editorOf(dock).click();
	await editorOf(dock).pressSequentially(words);
	return dock;
}

export const send = (dock, name = "Post") =>
	dock.getByRole("button", { exact: true, name }).click();

/** Waits for a message at the edge of the screen. */
export const said = (page, words) =>
	page
		.locator("[data-sonner-toast]")
		.filter({ hasText: words })
		.first()
		.waitFor();

/** The row of an open menu: on a phone a button in the drawer. */
export const row = (page, name) =>
	page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }))
		.or(page.getByRole("dialog").getByRole("link", { name }));
