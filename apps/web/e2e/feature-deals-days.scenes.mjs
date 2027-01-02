// The deals page on the last day of a sale (#481) and its category buttons
// (#483). The sale and its deals end at midnight where the viewer is, and two
// deals hold the category the way the scan stored it earlier: as a name.

import assert from "node:assert/strict";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const alone = true; // one sale only, and others fill the list
export const switches = {
	DEALS_CHECKOUT_ENABLED: "true",
	DEALS_TOKEN_SECRET: "made-up-deals-secret-for-the-tests-0002",
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const untilMidnight = ({ offset }) =>
	DAY_MS - ((Date.now() + offset * HOUR_MS) % DAY_MS);
/** Two zones without summer time; the day must not end during the test. */
const [HERE] = [
	{ name: "Asia/Singapore", offset: 8 },
	{ name: "America/Bogota", offset: -5 },
].sort((one, other) => untilMidnight(other) - untilMidnight(one));
const END = Date.now() + untilMidnight(HERE);
const MIDNIGHT = new Date(Math.round(END / 1000) * 1000);

const day = (time, more) =>
	new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: HERE.name,
		...more,
	}).format(time);
const TODAY = MIDNIGHT.getTime() - DAY_MS / 2;
const TOMORROW = MIDNIGHT.getTime() + DAY_MS / 2;

const OFFERS = {
	ferry: "Two months free on the night plan",
	kettle: "Half price on every yearly plan",
	kite: "A third off the drawing app",
};

/** One sale of one day, as 12.12 is, with three deals: gives one's id. */
async function startSale(root) {
	mongo(`
		db.deals.deleteMany({});
		db.campaigns.deleteMany({});
		db.public_write_budgets.deleteMany({});
	`);
	const startsAt = new Date(MIDNIGHT.getTime() - DAY_MS).toISOString();
	const endsAt = MIDNIGHT.toISOString();
	const made = await root.call("POST", "/admin/campaigns", {
		countries: ["WW"],
		description: "A made-up sale of one day.",
		endsAt,
		inviteAt: new Date(MIDNIGHT.getTime() - 30 * DAY_MS).toISOString(),
		kinds: ["software"],
		name: "Lantern Day",
		reminderAt: new Date(MIDNIGHT.getTime() - 7 * DAY_MS).toISOString(),
		slug: "lantern-day",
		startsAt,
		status: "open",
	});
	for (const [host, headline] of Object.entries(OFFERS)) {
		await root.call("POST", "/admin/deals", {
			campaignId: made?.campaign?._id,
			countries: ["WW"],
			dealUrl: `https://${host}.example/sale`,
			endsAt,
			headline,
			kind: "software",
			merchantName: `Made-up ${host}`,
			merchantUrl: `https://${host}.example`,
			startsAt,
			status: "published",
		});
	}
	// The form stores the short form now; the scan stored the name.
	return mongoJson(`
		const store = (headline, category) =>
			db.deals.updateOne({ headline }, { $set: { category } });
		store(${JSON.stringify(OFFERS.kettle)}, "Developer Tools");
		store(${JSON.stringify(OFFERS.kite)}, "Design");
		JSON.stringify(String(db.deals.findOne({ headline: ${JSON.stringify(OFFERS.kettle)} })._id));
	`);
}

/** Exactly these offers are on the page. */
async function offers(page, wanted) {
	for (const headline of Object.values(OFFERS)) {
		const offer = page.locator("main").getByText(headline, { exact: true });
		if (wanted.includes(headline)) {
			await offer.first().waitFor();
		} else {
			await offer.first().waitFor({ state: "hidden" });
		}
	}
}

export const scenes = [
	{
		context: { timezoneId: HERE.name },
		name: "last-day",
		play: async ({ open, page, shot, site }) => {
			const kettle = await startSale(site.people.root);
			await open("/deals");
			const main = page.locator("main");
			await offers(page, Object.values(OFFERS));
			const banner = main
				.getByText("Update Night Deals")
				.filter({ hasText: day(TODAY) });
			await banner.waitFor();
			const words = await banner.innerText();
			assert.ok(!/ to /i.test(words), `the banner says "${words}"`);
			assert.equal(await main.getByText("Ends today").count(), 3);
			assert.equal(await main.getByText("Ends tomorrow").count(), 0);
			await shot("1-banner");
			await main.getByText("Ends today").first().scrollIntoViewIfNeeded();
			await shot("2-card");
			await open(`/deals/lantern-day/${kettle}`);
			await main
				.getByText(`Valid until ${day(TODAY, { year: "numeric" })}.`)
				.waitFor();
			const text = await main.innerText();
			assert.ok(!text.includes(day(TOMORROW)), "the page names tomorrow");
			await shot("3-deal");
		},
	},
	{
		name: "categories",
		play: async ({ open, page, quiet, shot }) => {
			await open("/deals");
			const buttons = page.getByRole("navigation", { name: "Categories" });
			for (const [name, wanted, picture] of [
				["Developer Tools", [OFFERS.kettle], "4-developer-tools"],
				["All deals", Object.values(OFFERS)],
				["Design", [OFFERS.kite], "5-design"],
			]) {
				const button = buttons.getByRole("link", { exact: true, name });
				await button.click();
				await offers(page, wanted);
				await quiet();
				assert.equal(await button.getAttribute("aria-current"), "page");
				if (picture) {
					await button.scrollIntoViewIfNeeded();
					await shot(picture);
				}
			}
		},
	},
];
