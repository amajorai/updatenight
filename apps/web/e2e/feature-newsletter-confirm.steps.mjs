// Steps of feature-newsletter-confirm.scenes.mjs: the made-up people, their
// reader rows, mails and links, and the script that links readers.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { outbox, tries, trouble } from "./feature-newsletter.outside.mjs";
import { switches as newsletter } from "./feature-newsletter.scenes.mjs";
import { API, mongo, mongoJson, REPO, WEB } from "./real-site.stack.mjs";

const CONFIRM_LINK =
	/http:\/\/localhost:3001\/newsletter\/confirm\?token=([\w.-]+)/;
const SCRIPT = "packages/db/scripts/link-digest-readers.ts";
// Never from the environment: the script writes.
const TEST_DATABASE = "mongodb://127.0.0.1:27117/real_site";

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const mailsTo = (address, from) =>
	outbox.slice(from).filter((one) => JSON.stringify(one.to).includes(address));

/** Accounts with a proven address, or without one. */
export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const people = {
		// Joined the digest signed out, then made an account.
		mira: new Person("Mira Reader", "confirm-mira"),
		// Not the owner of the links she opens; the script must not link her.
		uma: new Person("Uma Unproven", "confirm-uma"),
		// The one the script links.
		vera: new Person("Vera Proven", "confirm-vera"),
		// Has a reader under an address from before.
		hana: new Person("Hana Moved", "confirm-hana"),
		// Her digest settings cannot be read at first.
		nell: new Person("Nell Unread", "confirm-nell"),
	};
	for (const person of Object.values(people)) {
		await person.join();
	}
	const { mira, uma } = people;
	mongo(
		`db.user.updateMany({ email: { $in: ${JSON.stringify([mira.email, uma.email])} } }, { $set: { emailVerified: false } })`
	);
	await mira.signIn();
	await uma.signIn();
	const emails = Object.values(people).map((person) => person.email);
	const ids = mongoJson(
		`JSON.stringify(db.user.find({ email: { $in: ${JSON.stringify(emails)} } }).toArray().map((one) => [one.email, String(one._id)]))`
	);
	return { ids: Object.fromEntries(ids), people };
}

/** The reader rows of the addresses, by address. */
export function readers(...emails) {
	const rows = mongoJson(
		`JSON.stringify(db.newslettersubscribers.find({ email: { $in: ${JSON.stringify(emails)} } }).toArray().map((one) => ({ email: one.email, id: String(one._id), status: one.status, userId: one.userId ? String(one.userId) : null })))`
	);
	return Object.fromEntries(rows.map((row) => [row.email, row]));
}

export const reader = (email) => readers(email)[email];

/**
 * Takes away what the view before left of these addresses, and the counted
 * signups: feature-newsletter signs up from the same address at the same time.
 */
export function forget(...emails) {
	const list = JSON.stringify(emails);
	mongo(
		`db.public_write_budgets.deleteMany({}); db.newslettersubscribers.deleteMany({ email: { $in: ${list} } }); db.newslettermailboxes.deleteMany({ _id: { $in: ${list} } })`
	);
}

export async function mailTo(address, from, fits) {
	for (let tries = 0; tries < 60; tries += 1) {
		const found = mailsTo(address, from).find(fits);
		if (found) {
			return found;
		}
		await pause(250);
	}
	const got = mailsTo(address, from).map((one) => one.subject);
	throw new Error(`no such mail to ${address}, only: ${got.join(", ")}`);
}

export function tokenIn(mail) {
	const found = `${mail.text} ${mail.html}`.match(CONFIRM_LINK);
	assert.ok(found, `no confirm link in "${mail.subject}"`);
	return found[1];
}

export const confirmPage = (token) => `/newsletter/confirm?token=${token}`;

/**
 * The mail as a page. Not through `route`: once the site's service worker is
 * there, it asks for the page itself, and Chromium then shows the site's 404.
 */
export async function mailShot(page, shot, name, mail) {
	await page.setContent(mail.html);
	await shot(name, { fullPage: true });
}

/**
 * Asks for the digest with the account's own address and gives the mail. The
 * site answers before the mail is handed over. When that fails, the server
 * gives the place of the mail back, so the reader may use "Try again" at once
 * (confirmation-requests.ts). So does this, one time, and it says so in the
 * log. A place that is taken with no mail is a fault.
 */
export async function askFromAccount({ page, shot }, name, email, fits) {
	const main = page.getByRole("main");
	const from = outbox.length;
	const places = () =>
		mongoJson(
			`JSON.stringify(db.newslettersubscribers.findOne({ email: "${email}" }).confirmSends.length)`
		);
	const before = places();
	for (let turn = 1; ; turn += 1) {
		const asked = [];
		const note = (request) => {
			if (request.url().includes("/api/newsletter/")) {
				asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
			}
		};
		page.on("request", note);
		await main.getByRole("button", { name: "Get the digest" }).first().click();
		await page.getByText("Check your inbox to confirm").first().waitFor();
		page.off("request", note);
		if (turn === 1) {
			await shot(name);
		}
		try {
			return { from, mail: await mailTo(email, from, fits) };
		} catch (error) {
			const taken = places() - before;
			if (turn > 1 || taken > 0) {
				throw new Error(`${error.message}; ${taken} places taken; ${asked}`);
			}
			console.log(`newsletter-confirm: ${error.message}; again; ${asked}`);
			await main.getByRole("button", { name: "Try again" }).first().click();
		}
	}
}

export async function signInAs(context, person) {
	await context.clearCookies();
	await context.addCookies(
		[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
	);
}

export async function signUp(page, address) {
	const field = page.getByRole("main").getByRole("textbox", { name: "Email" });
	await field.first().fill(address);
	await field.first().press("Enter");
	await page.getByText("Check your inbox to confirm").first().waitFor();
}

/** What the field says once the reader asked for the mail. */
export const askedWords = (page) =>
	page
		.getByRole("main")
		.getByRole("status")
		.filter({ hasText: "Check your inbox to confirm" })
		.first()
		.innerText();

/**
 * Signs up while the mail service has `kind` of trouble with the first try,
 * and checks that the second try brought one mail that counts once.
 */
export async function signUpInTrouble(page, address, kind) {
	trouble.set(address, kind);
	const from = outbox.length;
	await signUp(page, address);
	const words = await askedWords(page);
	await mailTo(address, from, () => true);
	// The id is written after the service answered.
	let row;
	for (let turn = 0; turn < 40; turn += 1) {
		row = mongoJson(
			`JSON.stringify(db.newslettersubscribers.findOne({ email: "${address}" }, { _id: 0, confirmProviderIds: 1, confirmSends: 1 }))`
		);
		if (row.confirmProviderIds?.length) {
			break;
		}
		await pause(250);
	}
	const keys = tries.filter((one) => one.to === address).map((one) => one.key);
	assert.equal(keys.length, 2, `${kind}: not tried once more, or too often`);
	assert.ok(keys[0], `${kind}: no key`);
	assert.equal(keys[0], keys[1], `${kind}: the second try had another key`);
	assert.equal(mailsTo(address, from).length, 1, `${kind}: not one mail`);
	assert.equal(row.confirmSends.length, 1, `${kind}: not counted once`);
	assert.equal(row.confirmProviderIds?.length, 1, `${kind}: no id kept`);
	return words;
}

export const subscribed = (page) =>
	page
		.getByRole("main")
		.getByText("You get the weekly digest")
		.first()
		.waitFor();

/** A real confirm link of a reader, mailed 31 days ago; it works for 30. */
export function oldToken(subscriberId) {
	const { status, stderr, stdout } = spawnSync(
		"bun",
		[
			"-e",
			`const { signConfirmToken } = await import("./src/newsletter-tokens.ts");
			process.stdout.write(signConfirmToken({ current: process.env.MADE_UP_SECRET }, {
				now: new Date(Date.now() - 31 * 86400000),
				subscriberId: process.env.SUBSCRIBER,
			}));`,
		],
		{
			cwd: path.join(REPO, "packages/db"),
			encoding: "utf8",
			env: {
				...process.env,
				MADE_UP_SECRET: newsletter.NEWSLETTER_TOKEN_SECRET,
				SUBSCRIBER: subscriberId,
			},
		}
	);
	assert.equal(status, 0, stderr);
	return stdout.trim();
}

/** The same link with one part of it changed by hand. */
export function changedTokens(token, otherId) {
	const [version, purpose, id, extra, expiry, signature] = token.split(".");
	const first = signature.startsWith("A") ? "B" : "A";
	const join = (...parts) => parts.join(".");
	return {
		"a later end": join(
			version,
			purpose,
			id,
			extra,
			Number(expiry) + 86_400,
			signature
		),
		"another purpose": join(version, "m", id, extra, expiry, signature),
		"another reader": join(version, purpose, otherId, extra, expiry, signature),
		"another signature": join(
			version,
			purpose,
			id,
			extra,
			expiry,
			`${first}${signature.slice(1)}`
		),
	};
}

export function post(route, body, type = "application/json") {
	return fetch(`${API}/api/newsletter${route}`, {
		body,
		headers: { "Content-Type": type, Origin: WEB },
		method: "POST",
	});
}

export function runScript(...args) {
	const { status, stderr, stdout } = spawnSync("bun", [SCRIPT, ...args], {
		cwd: REPO,
		encoding: "utf8",
		env: { ...process.env, DATABASE_URL: TEST_DATABASE },
	});
	const lines = stdout.trim().split("\n");
	return {
		counts: status === 0 ? JSON.parse(lines.at(-1)) : null,
		head: lines[0],
		status,
		words: `${stdout}${stderr}`,
	};
}
