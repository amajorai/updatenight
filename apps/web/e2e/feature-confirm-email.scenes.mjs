// The mail that asks a new member to confirm their address, and the page it
// opens (#728): it goes out with the sign-up, opening it changes nothing, a
// signed-in member keeps the password, and without signing in the password
// goes. Mail only goes to the made-up service.

import assert from "node:assert/strict";
import { switches as mails } from "./feature-alert-mails.scenes.mjs";
import { outbox } from "./feature-newsletter.outside.mjs";
import { PASSWORD } from "./real-site.seed.mjs";
import { mongoJson, WEB } from "./real-site.stack.mjs";

export const switches = mails;

const LINK = /http:\/\/localhost:3001(\/confirm-email\?[^\s"<>()]+)/;
const SUBJECT = "Did you create an Update Night account?";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The confirmation mails to an address. */
const mailsTo = (email) =>
	outbox.filter(
		(one) => one.subject === SUBJECT && JSON.stringify(one.to).includes(email)
	);

async function mailTo(email) {
	for (let tries = 0; tries < 40; tries += 1) {
		const [mail] = mailsTo(email);
		if (mail) {
			return mail;
		}
		await pause(250);
	}
	throw new Error(`no confirmation mail to ${email}`);
}

/** The page the mail opens, as an address on this site. */
async function linkFor(email) {
	const { text } = await mailTo(email);
	const found = text.match(LINK);
	assert.ok(found, `no link to the page in: ${text}`);
	return found[1];
}

/** What the database says about the account. */
const stateOf = (email) =>
	mongoJson(`
		const user = db.user.findOne({ email: ${JSON.stringify(email)} });
		const ids = [user._id, String(user._id)];
		JSON.stringify({
			password: db.account.countDocuments({ providerId: "credential", userId: { $in: ids } }),
			sessions: db.session.countDocuments({ userId: { $in: ids } }),
			verified: user.emailVerified,
		});
	`);

/** A new person who signed up with the form of the API, not signed in here. */
async function signUp(site, view, name) {
	const Person = site.people.blank.constructor;
	const person = new Person("Cora Confirm", `cora-${name}-${view.name}`);
	await person.call("POST", "/auth/sign-up/email", {
		email: person.email,
		name: person.name,
		password: PASSWORD,
	});
	return person;
}

const signedIn = (context, person) =>
	context.addCookies(
		[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
	);

const confirmed = (page) =>
	page.getByRole("heading", { name: "Your email is confirmed" }).waitFor();

export const scenes = [
	{
		name: "signed-in",
		play: async ({ context, open, page, shot, site, view }) => {
			const cora = await signUp(site, view, "in");
			const mail = await mailTo(cora.email);
			assert.equal(mailsTo(cora.email).length, 1, "more than one mail");
			const link = await linkFor(cora.email);
			await page.setContent(mail.html);
			await shot("1-mail", { fullPage: true });

			await signedIn(context, cora);
			await open(link);
			const button = page.getByRole("button", { name: "Confirm my email" });
			await button.waitFor();
			await shot("2-ask");
			assert.equal(stateOf(cora.email).verified, false, "opening it confirmed");

			await button.click();
			await confirmed(page);
			await shot("3-confirmed");
			const after = stateOf(cora.email);
			assert.equal(after.verified, true);
			assert.equal(after.password, 1, "the password is gone");
			await page.getByRole("link", { name: "Continue" }).click();
			await page.waitForURL((url) => url.pathname === "/account");
			const panel = page.getByRole("region", { name: "Verify your email" });
			assert.equal(await panel.count(), 0);
		},
	},
	{
		name: "sign-in-first",
		play: async ({ open, page, shot, site, view }) => {
			const cora = await signUp(site, view, "first");
			await open(await linkFor(cora.email));
			await page.getByRole("link", { name: "Sign in first" }).click();
			const dialog = page.getByRole("dialog");
			await dialog.getByPlaceholder("Email").fill(cora.email);
			await dialog.getByPlaceholder("Password").fill(PASSWORD);
			await shot("4-sign-in-over-it");
			await dialog
				.getByRole("button", { exact: true, name: "Sign in" })
				.click();
			await page.getByRole("button", { name: "Confirm my email" }).click();
			await confirmed(page);
			assert.equal(stateOf(cora.email).password, 1, "the password is gone");
		},
	},
	{
		name: "signed-out",
		play: async ({ open, page, shot, site, view }) => {
			const cora = await signUp(site, view, "out");
			const link = await linkFor(cora.email);
			await open(link);
			const button = page.getByRole("button", {
				name: "Confirm without signing in",
			});
			await button.waitFor();
			await shot("5-two-ways");
			const before = stateOf(cora.email);
			assert.deepEqual([before.password, before.verified], [1, false]);

			await button.click();
			await confirmed(page);
			await shot("6-confirmed-without-password");
			assert.deepEqual(stateOf(cora.email), {
				password: 0,
				sessions: 1,
				verified: true,
			});
			await page.getByRole("link", { name: "Continue" }).click();
			await page.waitForURL((url) => url.pathname === "/account");
		},
	},
	{
		name: "bad-links",
		play: async ({ open, page, shot }) => {
			await open("/confirm-email");
			await page.getByText("Open this page from your email").waitFor();
			await shot("7-no-link");
			await open("/confirm-email?token=made-up");
			await page.getByText("This link does not work").waitFor();
			await shot("8-broken");
		},
	},
];
