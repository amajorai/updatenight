// The phone drawer (#702): it opens at half the screen, can be pulled up to
// nearly all of it and back down, and a tap on its handle does the same. And
// the gestures of the site: swipe between tabs, hold a card for its menu, pull
// a list down to load it again. A wide screen has none of it.

import {
	CARD,
	cardBox,
	drag,
	hasFinger,
	holdAt,
	must,
	mustBeFull,
	mustBeHalf,
	mustShowButtons,
	onPhone,
	showKeyboard,
} from "./phone-drawers.steps.mjs";

const LARGER = { name: "Make larger" };
const SMALLER = { name: "Make smaller" };
const MORE_ACTIONS = /^More actions for /;
const MIDDLE = 195;

const bodyTop = (page) =>
	page
		.locator(`${CARD} [data-slot=drawer-body]`)
		.last()
		.evaluate((body) => body.scrollTop);

const openLong = async ({ open, page }) => {
	await open("/");
	await page.getByRole("button", { name: "Open side panel" }).tap();
	await page.getByRole("dialog", { name: "Side panel" }).waitFor();
};

export const scenes = [
	{
		as: "bo",
		name: "long",
		play: async ({ open, page, shot }) => {
			if (!onPhone(page)) {
				return;
			}
			await openLong({ open, page });
			await mustBeHalf(page, "as it opens");
			await shot("long-1-half");
			await page.getByRole("button", LARGER).tap();
			await mustBeFull(page, "after a tap on the handle");
			await shot("long-2-full");
			await page.getByRole("button", SMALLER).tap();
			await mustBeHalf(page, "after a second tap");
			await page.getByRole("button", LARGER).tap();
			await page.goBack();
			await page.locator(CARD).waitFor({ state: "hidden" });
			await page.getByRole("button", { name: "Open side panel" }).tap();
			await mustBeHalf(page, "the next time it opens");
		},
	},
	{
		as: "bo",
		name: "pull",
		play: async ({ open, page, shot }) => {
			if (!(onPhone(page) && hasFinger(page))) {
				return;
			}
			await openLong({ open, page });
			await mustBeHalf(page, "as it opens");
			await drag(page, { x: MIDDLE, y: 700 }, { x: MIDDLE, y: 350 });
			await mustBeFull(page, "pulled up by its content");
			must((await bodyTop(page)) === 0, "the content scrolled on the way up");
			await drag(page, { x: MIDDLE, y: 700 }, { x: MIDDLE, y: 400 });
			await mustBeFull(page, "scrolled at full height");
			const down = await bodyTop(page);
			must(down > 50, `the content does not scroll at full height: ${down}`);
			await shot("pull-1-scrolled");
			// From the middle of the list the content goes back first.
			await drag(page, { x: MIDDLE, y: 400 }, { x: MIDDLE, y: 440 });
			await mustBeFull(page, "scrolled back a little");
			must((await bodyTop(page)) < down, "the content does not scroll back");
			await page
				.locator(`${CARD} [data-slot=drawer-body]`)
				.last()
				.evaluate((body) => {
					body.scrollTop = 0;
				});
			await drag(page, { x: MIDDLE, y: 300 }, { x: MIDDLE, y: 640 });
			await mustBeHalf(page, "pulled down from its top");
			await shot("pull-2-half-again");
			await drag(page, { x: MIDDLE, y: 500 }, { x: MIDDLE, y: 820 });
			await page.locator(CARD).waitFor({ state: "hidden" });
		},
	},
	{
		as: "bo",
		name: "form",
		play: async ({ open, page, shot, site }) => {
			if (!onPhone(page)) {
				return;
			}
			await open(`/tools/${site.catalog.entries.tool.slug}`);
			await page
				.getByRole("button", { exact: true, name: "More actions" })
				.filter({ visible: true })
				.first()
				.tap();
			await page
				.locator("[data-slot=drop-drawer-item]", { hasText: "Request update" })
				.tap();
			await page.getByRole("dialog", { name: "Request an update" }).waitFor();
			await mustBeHalf(page, "a form as it opens");
			await mustShowButtons(page, "a form at half height");
			await shot("form-1-half");
			const field = page.getByLabel("Additional comments");
			await field.tap();
			await field.fill("The price is from last year.");
			await page.waitForTimeout(700);
			await mustShowButtons(page, "a form while typing");
			await shot("form-2-typing");
			await showKeyboard(page);
			const card = await cardBox(page);
			const keyboardTop = page.viewportSize().height - 336;
			must(
				card.y >= 0 && card.y + card.height <= keyboardTop,
				`the keyboard covers the drawer: ${JSON.stringify(card)}`
			);
			const box = await field.boundingBox();
			must(
				box.y >= card.y && box.y + box.height <= card.y + card.height,
				"the field is out of view with the keyboard up"
			);
			await mustShowButtons(page, "a form above the keyboard");
			await shot("form-3-keyboard");
		},
	},
	{
		as: "bo",
		name: "short",
		play: async ({ open, page, shot, view }) => {
			await open("/tools");
			const more = page
				.getByRole("button", { name: MORE_ACTIONS })
				.filter({ visible: true })
				.first();
			if (!onPhone(page)) {
				await more.click();
				await page.locator("[data-slot=dropdown-menu-content]").waitFor();
				must(
					(await page.locator(CARD).count()) === 0,
					`a drawer at ${view.width}`
				);
				await shot("short-menu");
				return;
			}
			await more.tap();
			await page.locator(CARD).waitFor();
			const box = await mustBeHalf(page, "a short menu");
			must(
				box.height < page.viewportSize().height / 2 - 20,
				"a short menu does not keep its own height"
			);
			must(
				(await page.getByRole("button", LARGER).count()) === 0,
				"a short menu can be made larger"
			);
			await shot("short-menu");
		},
	},
	{
		as: "bo",
		name: "gestures",
		play: async ({ open, page, shot }) => {
			if (!(onPhone(page) && hasFinger(page))) {
				return;
			}
			await open("/messages");
			await drag(page, { x: 320, y: 420 }, { x: 90, y: 425 }, { steps: 8 });
			await page.waitForURL("**/messages/requests");
			await shot("gestures-1-next-tab");
			await drag(page, { x: 90, y: 420 }, { x: 320, y: 425 }, { steps: 8 });
			await page.waitForURL((url) => url.pathname === "/messages");

			await open("/tools");
			const before = page.url();
			const title = page.locator("[data-hold-menu] h3").first();
			await title.scrollIntoViewIfNeeded();
			const at = await title.boundingBox();
			await holdAt(page, { x: at.x + 20, y: at.y + at.height / 2 });
			await page.locator(CARD).waitFor();
			await mustBeHalf(page, "the menu of a held card");
			must(page.url() === before, "letting go of a held card opened it");
			await shot("gestures-2-held-card");

			await open("/news");
			const status = page
				.getByRole("status")
				.filter({ hasText: "Refreshing the news" });
			// Over in a moment here, so the page itself notes what it said.
			await page.evaluate(() => {
				globalThis.saidNow = "";
				new MutationObserver(() => {
					for (const one of document.querySelectorAll("[role=status]")) {
						globalThis.saidNow += one.textContent;
					}
				}).observe(document.body, {
					characterData: true,
					childList: true,
					subtree: true,
				});
			});
			await drag(page, { x: MIDDLE, y: 200 }, { x: MIDDLE, y: 560 });
			await page.waitForFunction(() =>
				globalThis.saidNow.includes("Refreshing the news")
			);
			await status.waitFor({ state: "detached" });
		},
	},
];
