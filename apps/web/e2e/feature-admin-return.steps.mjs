// Steps of feature-admin-return.scenes.mjs: the made-up admins, the rule that
// asks them for a second step, their authenticator app, and the sign-in.

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { PASSWORD } from "./real-site.seed.mjs";
import { mongo, WEB } from "./real-site.stack.mjs";

const VIEWS = ["1440-light", "1440-dark", "390-light", "390-dark"];
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const CODE_MS = 30_000;

/**
 * A new admin and one with an old sign-in for every view, since a set-up
 * works once, and a member. The rule asks only them: everybody who was here
 * before is spared, so no other feature meets it.
 */
export async function addPeople(site) {
	mongo(
		`db.two_step_policy.updateOne({ _id: "admins" }, {
			$set: {
				enforceAt: new Date(Date.now() + 7 * 86400000),
				noticeUserIds: db.user.find().toArray().map((one) => String(one._id)),
			},
			$setOnInsert: { startedAt: new Date() },
		}, { upsert: true })`
	);
	const Person = site.people.blank.constructor;
	const made = { member: new Person("Mio Member", "return-member") };
	await made.member.join();
	for (const view of VIEWS) {
		made[`new ${view}`] = new Person("Nell Newkey", `return-new-${view}`);
		made[`old ${view}`] = new Person("Otto Oldkey", `return-old-${view}`);
		await made[`new ${view}`].join("admin");
		await made[`old ${view}`].join("admin");
	}
	return made;
}

/** Makes every sign-in of `person` two hours old. */
export function ageSignIns(person) {
	const changed = mongo(
		`const owner = db.user.findOne({ email: ${JSON.stringify(person.email)} });
		db.session.updateMany(
			{ userId: { $in: [owner._id, String(owner._id)] } },
			{ $set: { createdAt: new Date(Date.now() - 2 * 3600000) } }
		).modifiedCount`
	);
	assert.notEqual(Number(changed), 0, "no sign-in was made older");
}

/** What an authenticator app does with the key it was given. */
class App {
	constructor(secret) {
		const bits = [...secret]
			.map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, "0"))
			.join("");
		this.key = Buffer.from(
			(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2))
		);
		this.last = 0;
	}

	/** The code of now, or the next one when that was used: each works once. */
	code() {
		this.last = Math.max(this.last + 1, Math.floor(Date.now() / CODE_MS));
		const moment = Buffer.alloc(8);
		moment.writeBigUInt64BE(BigInt(this.last));
		const hash = createHmac("sha1", this.key).update(moment).digest();
		const at = hash.at(-1) % 16;
		const number = (hash.readUInt32BE(at) % 2 ** 31) % 1_000_000;
		return String(number).padStart(6, "0");
	}
}

/** The sign-in page is open, and knows the page to come back to. */
export async function atSignIn(page, address) {
	await page.waitForURL((url) => url.pathname === "/login");
	assert.equal(new URL(page.url()).searchParams.get("redirect"), address);
}

export async function signIn(page, person) {
	// Exact: the digest's "name@email.com" can be behind the sign-in window.
	await page.getByPlaceholder("Email", { exact: true }).fill(person.email);
	await page.getByPlaceholder("Password").fill(PASSWORD);
	// Before this the form only asks to wait for the check.
	await page
		.getByText("Made-up security check passed")
		.filter({ visible: true })
		.first()
		.waitFor();
	await page.getByRole("button", { exact: true, name: "Sign in" }).click();
}

/** The admin area asks for a second step, at the address that was opened. */
export async function atSetUp(page, address) {
	await page.waitForURL((url) => url.href === `${WEB}${address}`);
	await page.getByRole("heading", { name: "Two-step sign-in" }).waitFor();
	await page.getByTestId("two-step-methods").waitFor();
}

/** Asks for an app with the password; the server may still say no. */
export async function askForApp(page) {
	await page
		.getByRole("button", { name: "Set up an authenticator app" })
		.click();
	await page.getByLabel("Your password").fill(PASSWORD);
	await page.getByRole("button", { exact: true, name: "Continue" }).click();
}

/** Sets an app up, up to the button that leads on. */
export async function setUpApp(page) {
	await askForApp(page);
	const link = page.locator('a[href^="otpauth:"]');
	await link.waitFor({ state: "attached" });
	const secret = new URL(await link.getAttribute("href")).searchParams.get(
		"secret"
	);
	const app = new App(secret);
	await page.getByLabel("Then type the code the app shows").fill(app.code());
	await page.getByTestId("recovery-codes").waitFor();
	return app;
}

/** The page is open at its whole address, and still is after a reload. */
export async function landsOn(page, address, sees) {
	await page.waitForURL((url) => url.href === `${WEB}${address}`);
	await sees(page);
	await page.reload();
	await sees(page);
	assert.equal(page.url(), `${WEB}${address}`);
}
