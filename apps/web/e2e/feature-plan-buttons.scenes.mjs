// What the plan cards on /pricing offer a member who already pays (#652): a
// smaller plan leads to the account page, and Lifetime has nothing to end.
// Made-up people only; no checkout is ever opened.

import { mongo } from "./real-site.stack.mjs";

const PIA = "pia-plans";
const ACCOUNT = /\/account(\?|$)/;
const text = JSON.stringify;

export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const pia = new Person("Pia Plans", PIA);
	await pia.join();
	await pia.profile();
	site.people.planner = pia;
}

function setPlan(tier) {
	mongo(`db.subscriptions.updateOne(
		{ userId: db.user.findOne({ email: ${text(`${PIA}@example.com`)} })._id },
		{ $set: { tier: ${text(tier)}, status: "active", updatedAt: new Date() } },
		{ upsert: true })`);
}

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

/** Counts the calls that would start a payment, and lets none through. */
async function watchCheckout(page) {
	const calls = [];
	await page.route("**/api/**checkout**", (route) => {
		calls.push(route.request().url());
		return route.abort();
	});
	return calls;
}

const downgrades = (page) =>
	page.getByRole("main").getByRole("link", { exact: true, name: "Downgrade" });

/** Every Downgrade on the page opens the account page and starts no payment. */
async function goDown({ open, page, shot }, tier, count, picture) {
	setPlan(tier);
	const calls = await watchCheckout(page);
	await open("/pricing");
	await downgrades(page).first().waitFor();
	must(
		(await downgrades(page).count()) === count,
		`${tier}: not ${count} Downgrade links`
	);
	await downgrades(page).last().scrollIntoViewIfNeeded();
	await shot(`${picture}-pricing`);
	for (let card = 0; card < count; card += 1) {
		await open("/pricing");
		await downgrades(page).nth(card).click();
		await page.waitForURL(ACCOUNT);
	}
	await page.getByRole("button", { name: "Manage subscription" }).waitFor();
	await shot(`${picture}-account`);
	must(calls.length === 0, `${tier}: a checkout was started`);
}

export const scenes = [
	{
		as: "planner",
		name: "pro-goes-down",
		play: (scene) => goDown(scene, "pro", 1, "1-pro"),
	},
	{
		as: "planner",
		name: "older-plan-goes-down",
		play: (scene) => goDown(scene, "studio", 2, "2-older-plan"),
	},
	{
		as: "planner",
		name: "lifetime-has-nothing-to-end",
		play: async ({ open, page, shot }) => {
			setPlan("lifetime");
			await open("/pricing");
			const included = page
				.getByRole("main")
				.getByRole("button", { exact: true, name: "Included" });
			await included.first().waitFor();
			must(await included.first().isDisabled(), "Included can be pressed");
			must(
				(await page.getByRole("main").getByText("Downgrade").count()) === 0,
				"Lifetime is offered a Downgrade"
			);
			await included.first().scrollIntoViewIfNeeded();
			await shot("3-lifetime-pricing");
		},
	},
];
