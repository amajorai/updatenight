// The site's own select and date fields (#714), in place of the browser's: the
// time zone setting with its search, and the form for a community event with a
// list and the calendar open, with the mouse, a finger and the keyboard.
// Nothing is sent: the zone stays in this browser, and the event is not listed.

import assert from "node:assert/strict";
import {
	openOptions,
	optionOf,
	optionsGone,
	pickedValue,
	selectNamed,
	typeDate,
	valueInput,
} from "./pick.mjs";
import { WEB } from "./real-site.stack.mjs";

const ZONE = "Asia/Singapore";
const ZONE_COOKIE = "un-tz";
const TYPED = "12 Dec 2030, 19:30";
const TYPED_VALUE = "2030-12-12T19:30";
/** Between a phone and a desktop: the scenes play there too. */
const TABLET = { height: 1180, width: 820 };
const TALLEST = 6000;

const zoneField = (page) =>
	page.locator(
		"section[aria-labelledby=account-timezone-title] [data-slot=select-trigger]"
	);

/** In the middle, so that what opens has room and is in the picture. */
const center = (field) =>
	field.evaluate((element) => element.scrollIntoView({ block: "center" }));

/** No field of the browser's own, and nothing to scroll sideways. */
async function looksRight(page) {
	assert.equal(await page.locator("select").count(), 0, "a browser select");
	const wider = await page.evaluate(() =>
		[document.documentElement, document.querySelector("main")].map((box) =>
			box ? box.scrollWidth - box.clientWidth : 0
		)
	);
	assert.ok(Math.max(...wider) <= 1, `${wider} px wider than the window`);
}

/** The pages scroll inside the window, so a whole one needs a tall window. */
async function shotWhole(page, shot, name) {
	const size = page.viewportSize();
	const more = await page.evaluate(() =>
		Math.max(
			0,
			...[...document.querySelectorAll("*")]
				.filter((one) =>
					["auto", "scroll"].includes(getComputedStyle(one).overflowY)
				)
				.map((one) => one.scrollHeight - one.clientHeight)
		)
	);
	await page.setViewportSize({
		height: Math.min(size.height + more, TALLEST),
		width: size.width,
	});
	await shot(name, { fullPage: true });
	await page.setViewportSize(size);
}

async function openEventForm(open, page) {
	await open("/events?host=true");
	await page
		.getByRole("heading", { name: "Host something worth building for" })
		.waitFor();
	await page.getByLabel("Starts").waitFor();
}

/** What opens next to the start date, or in the drawer of a phone. */
const timeField = (page) =>
	page.getByRole("textbox", { exact: true, name: "Time" });

/** Waits until the keys go to the open list. */
const listHasKeys = (page) =>
	page.waitForFunction(
		() => document.activeElement?.getAttribute("role") === "listbox"
	);

/** Waits until a select holds this value. */
const holds = (page, field, value) =>
	field.and(page.locator(`[data-value="${value}"]`)).waitFor();

const played = [
	{
		as: "ada",
		// A zone that the search for "singapore" does not find.
		context: { timezoneId: "Europe/London" },
		name: "time-zone",
		play: async ({ context, open, page, shot }) => {
			await open("/account");
			const zone = zoneField(page);
			await center(zone);
			assert.equal(await pickedValue(zone), "auto");
			await looksRight(page);
			await shot("zone-1-closed");

			const list = await openOptions(zone);
			await optionOf(list, ZONE).waitFor({ state: "attached" });
			await looksRight(page);
			await shot("zone-2-open");

			const search = page.getByRole("combobox", { name: "Search Timezone" });
			await search.fill("singapore");
			await optionOf(list, "auto").waitFor({ state: "detached" });
			const found = await list.locator("[role=option]").allTextContents();
			assert.deepEqual(found, [ZONE]);
			await shot("zone-3-searched");

			// Enter takes the first choice that was found.
			await search.press("Enter");
			await optionsGone(page);
			await holds(page, zone, ZONE);
			const saved = (await context.cookies(WEB)).find(
				({ name }) => name === ZONE_COOKIE
			);
			assert.equal(decodeURIComponent(saved?.value ?? ""), `fixed:${ZONE}`);
			await open("/account");
			await holds(page, zone, ZONE);
			await center(zone);
			await shot("zone-4-saved");
		},
	},
	{
		as: "ada",
		name: "event-form",
		play: async ({ open, page, shot }) => {
			await openEventForm(open, page);
			await looksRight(page);
			await shotWhole(page, shot, "event-1-form");

			const format = selectNamed(page, "type");
			await center(format);
			const list = await openOptions(format);
			await looksRight(page);
			await shot("event-2-select-open");
			await optionOf(list, "meetup").click();
			await optionsGone(page);
			await holds(page, format, "meetup");
			assert.equal(await valueInput(format).inputValue(), "meetup");

			const starts = page.getByLabel("Starts");
			await center(starts);
			assert.equal(await typeDate(starts, TYPED), TYPED_VALUE);
			await page
				.locator("[data-slot=date-field]")
				.filter({ has: page.locator("#event-starts-at") })
				.getByRole("button", { name: "Open the calendar" })
				.click();
			await timeField(page).waitFor();
			assert.equal(await timeField(page).inputValue(), "19:30");
			await looksRight(page);
			await shot("event-3-date-open");
			await page.getByRole("button", { exact: true, name: "Done" }).click();
			await timeField(page).waitFor({ state: "detached" });
			assert.equal(await starts.inputValue(), TYPED);
			assert.equal(
				await page.locator("input[name=startsAt]").inputValue(),
				TYPED_VALUE
			);
			await shotWhole(page, shot, "event-4-filled");
		},
	},
	{
		as: "ada",
		name: "keyboard",
		play: async ({ open, page, shot }) => {
			await openEventForm(open, page);
			const format = selectNamed(page, "type");
			await center(format);
			await format.focus();
			await page.keyboard.press("ArrowDown");
			await listHasKeys(page);
			await page.keyboard.press("ArrowDown");
			await shot("keyboard-1-next-choice");
			await page.keyboard.press("Enter");
			await optionsGone(page);
			await holds(page, format, "hackathon");

			// Escape leaves it as it was.
			await format.focus();
			await page.keyboard.press("ArrowDown");
			await listHasKeys(page);
			await page.keyboard.press("End");
			await page.keyboard.press("Escape");
			await optionsGone(page);
			assert.equal(await pickedValue(format), "hackathon");

			// A letter picks without opening the list.
			const where = selectNamed(page, "mode");
			await where.focus();
			await page.keyboard.press("i");
			await holds(page, where, "in-person");
			assert.equal(await page.locator("[data-slot=option-list]").count(), 0);

			// The arrow opens the calendar from the text field of the date.
			await page.getByLabel("Starts").focus();
			await page.keyboard.press("ArrowDown");
			await timeField(page).waitFor();
			await page.keyboard.press("Escape");
			await timeField(page).waitFor({ state: "detached" });
			await looksRight(page);
			await shot("keyboard-2-picked");
		},
	},
];

/** The same scene at 820 px, in the two desktop views: once in each theme. */
function onTablet(scene) {
	return {
		...scene,
		name: `${scene.name}-820`,
		play: async (tools) => {
			if (tools.view.width < 500) {
				return;
			}
			await tools.page.setViewportSize(TABLET);
			await scene.play({
				...tools,
				shot: (name, options) => tools.shot(`${name}-820`, options),
			});
		},
	};
}

export const scenes = [...played, ...played.map(onTablet)];
