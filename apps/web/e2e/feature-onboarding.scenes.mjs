// Every step of the onboarding (#161), as a visitor and as a new member: pick,
// take a tile away, skip, and end at the feed.

import { addEntries, addOutlets } from "./feature-extra.data.mjs";

export async function prepare(site) {
	addEntries();
	addOutlets();
	const Person = site.people.blank.constructor;
	for (const width of ["1440-light", "1440-dark", "390-light", "390-dark"]) {
		const person = new Person("Olive Onboard", `olive-${width}`);
		await person.join();
		site.people[`olive-${width}`] = person;
	}
}

const TITLES = [
	"Which tools do you love?",
	"What do you build with?",
	"Where do you read the news?",
];

const count = (page) => page.locator("[data-pick-toggle]").count();

async function pickSome(page, places) {
	for (const at of places) {
		const tile = page.locator("[data-pick-toggle]").nth(at);
		await tile.click();
		if ((await tile.getAttribute("aria-pressed")) !== "true") {
			throw new Error(`tile ${at} was not picked`);
		}
	}
}

/** Goes through the three grids; the news one is skipped. */
async function grids({ page, shot }, prefix) {
	for (const [step, title] of TITLES.entries()) {
		await page.getByRole("heading", { level: 1, name: title }).waitFor();
		await page.waitForTimeout(1200);
		await shot(`${prefix}-${step + 1}-start`);
		await shot(`${prefix}-${step + 1}-whole`, { fullPage: true });
		const tiles = await count(page);
		if (tiles !== 12) {
			throw new Error(`"${title}" shows ${tiles} tiles, not 12`);
		}
		const empty = await page
			.locator("[data-pick-toggle] img")
			.evaluateAll(
				(all) =>
					all.filter((one) => one.complete && one.naturalWidth === 0).length
			);
		if (empty > 0) {
			throw new Error(`"${title}" shows ${empty} broken logos`);
		}
		await pickSome(page, [0, 5]);
		// Taking a tile away brings another one to its place, with the focus.
		const slot = page.locator("li[data-slot='2']");
		const before = await slot.innerText();
		await slot.hover();
		await slot.locator("[data-pick-remove]").click();
		await page.waitForTimeout(700);
		const after = await slot.innerText();
		const focused = await page.evaluate(() =>
			document.activeElement?.closest("li")?.getAttribute("data-slot")
		);
		if (before === after || focused !== "2") {
			throw new Error(
				`"${title}": ${before} became ${after}, focus on ${focused}`
			);
		}
		await shot(`${prefix}-${step + 1}-picked`);
		await page
			.getByRole("button", {
				exact: true,
				name: step === 2 ? "Skip" : "Continue",
			})
			.click();
	}
}

/**
 * WebKit asks the real network for made-up pictures behind the service
 * worker, and a tile without its picture swaps itself for another.
 */
const NO_WORKER = { serviceWorkers: "block" };

export const scenes = [
	{
		context: NO_WORKER,
		name: "visitor",
		play: async (tools) => {
			const { open, page, shot } = tools;
			await open("/onboarding");
			await grids(tools, "1-visitor");
			await page.waitForURL((url) => url.search.includes("sort=for-you"));
			await page.waitForTimeout(1500);
			await shot("2-visitor-feed");
			await open("/onboarding");
			await shot("3-visitor-again");
		},
	},
	...["1440-light", "1440-dark", "390-light", "390-dark"].map((name) => ({
		as: `olive-${name}`,
		context: NO_WORKER,
		name: `member-${name}`,
		play: async (tools) => {
			const { open, page, shot, view } = tools;
			// Each view has a member of its own who never saw the steps.
			if (view.name !== name) {
				return;
			}
			await open("/onboarding");
			await grids(tools, "4-member");
			await page
				.getByRole("heading", { level: 1, name: "Fill in your profile" })
				.waitFor();
			await shot("5-member-profile");
			await shot("5-member-profile-whole", { fullPage: true });
			await page.getByRole("button", { name: "Show my feed" }).click();
			await page.waitForURL((url) => url.search.includes("sort=for-you"));
			await page.waitForTimeout(1500);
			await shot("6-member-feed");
		},
	})),
];
