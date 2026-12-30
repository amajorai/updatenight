// The private Discord group of Pro on the account page (#137): join it, say no
// at Discord, and be refused by the server.

import { GUILD, group, ROLE } from "./feature-pro-discord.outside.mjs";
import { mongo } from "./real-site.stack.mjs";

export const switches = {
	DISCORD_PRO_BOT_TOKEN: "made-up",
	DISCORD_PRO_CLIENT_ID: "100000000000000004",
	DISCORD_PRO_CLIENT_SECRET: "only-for-the-test-site-on-this-machine-d",
	DISCORD_PRO_ENABLED: "true",
	DISCORD_PRO_GUILD_ID: GUILD,
	DISCORD_PRO_ROLE_ID: ROLE,
};

export function prepare() {
	mongo(`
		const now = new Date();
		db.subscriptions.insertOne({
			userId: db.user.findOne({ email: "cy-new@example.com" })._id, tier: "pro", status: "active",
			currentPeriodEnd: new Date(now.getTime() + 20 * 86400000), createdAt: now, updatedAt: now,
		});
	`);
}

const card = (page) => page.locator("#pro-discord");

/** From the card to the made-up Discord, and back with this answer. */
async function answer(page, words) {
	await card(page).getByRole("button").click();
	await page.waitForURL((url) => url.href.includes("discord.com"));
	await page.getByRole("link", { name: words }).click();
	await page.waitForURL((url) => url.pathname === "/account");
	await card(page).waitFor();
	await card(page).scrollIntoViewIfNeeded();
}

export const scenes = [
	{
		as: "cy",
		name: "join",
		play: async ({ open, page, shot }) => {
			mongo("db.prodiscordseats.deleteMany({})");
			group.banned = false;
			group.members.clear();
			await open("/account");
			await card(page).scrollIntoViewIfNeeded();
			await shot("1-not-joined");
			await answer(page, "Cancel");
			await shot("2-cancelled");
			group.banned = true;
			await answer(page, "Authorise");
			await shot("3-banned");
			group.banned = false;
			mongo("db.prodiscordseats.deleteMany({})");
			await page.reload();
			// The limit of joins an hour is the same for all four views.
			mongo("db.public_write_budgets.deleteMany({ _id: /pro-discord/ })");
			await answer(page, "Authorise");
			await card(page).getByText("Cy of the night is in the server").waitFor();
			await shot("4-joined");
		},
	},
	{
		as: "bo",
		name: "without-pro",
		play: async ({ open, page, shot }) => {
			await open("/account");
			await shot("5-without-pro", { fullPage: true });
			await open("/pricing");
			await page.getByText("discord").first().scrollIntoViewIfNeeded();
			await shot("6-pricing");
		},
	},
];
