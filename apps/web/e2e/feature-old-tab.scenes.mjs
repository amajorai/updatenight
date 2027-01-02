// A page that was opened before something changed: the form of a shared stack
// sends only what was changed in it (#560), and a plan that was sold out or
// bought meanwhile says so instead of "try again" (#442). Nothing is paid.

import assert from "node:assert/strict";
import { mongo } from "./real-site.stack.mjs";

export const alone = true; // the plans are sold out for everybody

const NEW_TITLE = "Log reading stack, mended";
const AGAIN = /try again/i;

const NEW_WORDS = "Mended in another tab, and only for us now.";

/** The stack as the seed made it, and no Lifetime plan sold. */
const startOver = () =>
	mongo(`
		db.subscriptions.deleteMany({ sold: "here" });
		db.sharedstacks.updateOne({ title: /^Log reading stack/ }, { $set: {
			description: "What we use to read logs.", listed: true,
			title: "Log reading stack",
		} });
		db.public_write_budgets.deleteMany({});
	`);

/** Sells plans: `count` Lifetime ones, to nobody who is here. */
const sell = (count) =>
	mongo(
		`db.subscriptions.insertMany(Array.from({ length: ${count} }, () => ({
			createdAt: new Date(), sold: "here", status: "active",
			tier: "lifetime", updatedAt: new Date(), userId: new ObjectId(),
		})));`
	);

export const scenes = [
	{
		as: "ada",
		name: "stack",
		play: async ({ open, page, shot, site }) => {
			startOver();
			const id = site.catalog.stack;
			const { ada } = site.people;
			await open(`/stacks/${id}`);
			// Another tab takes the stack out of the directory; this one is older.
			await ada.call("PATCH", `/stacks/${id}`, {
				description: NEW_WORDS,
				listed: false,
			});
			await page.getByRole("button", { exact: true, name: "Edit" }).click();
			const form = page.getByRole("dialog", { name: "Edit shared stack" });
			await form.getByLabel("Title").fill(NEW_TITLE);
			await shot("1-older-tab");
			await form.getByRole("button", { name: "Save changes" }).click();
			await page.getByText("Shared stack updated.").first().waitFor();
			await form.waitFor({ state: "hidden" });
			const now = await ada.call("GET", `/stacks/${id}`);
			assert.equal(now.title, NEW_TITLE);
			assert.equal(now.description, NEW_WORDS, "the older words are back");
			await open(`/stacks/${id}`);
			await page.getByText(NEW_WORDS).first().waitFor();
			await shot("2-newer-words-kept");
			await open("/stacks");
			const listed = page.locator("main").getByText("Log reading stack");
			assert.equal(await listed.count(), 0, "the stack is in All stacks");
			await shot("3-not-in-the-list");
		},
	},
	{
		as: "bo",
		expected: ["answered 409", "answered 503", "console:"],
		name: "plans",
		play: async ({ open, page, shot, site }) => {
			startOver();
			const seats = await site.people.bo.call("GET", "/billing/lifetime");
			sell(seats.remaining - 1);
			await open("/pricing");
			const claim = page.getByRole("button", { name: "Claim lifetime access" });
			await claim.scrollIntoViewIfNeeded();
			await shot("4-one-left");
			// Somebody else buys the last one.
			sell(1);
			await claim.click();
			const said = page.locator("main").getByRole("alert");
			await said.getByText("Founding Lifetime is sold out.").waitFor();
			await claim.waitFor({ state: "hidden" });
			assert.equal(await said.getByText(AGAIN).count(), 0);
			await said.scrollIntoViewIfNeeded();
			await shot("5-sold-out");
			// This server sells nothing: that does not pass by trying again.
			await page.getByRole("button", { exact: true, name: "Upgrade" }).click();
			await said
				.getByText("Checkout is not configured for this plan.")
				.waitFor();
			assert.equal(await said.getByText(AGAIN).count(), 0);
			await said.scrollIntoViewIfNeeded();
			await shot("6-not-on-sale");
			startOver();
		},
	},
];
