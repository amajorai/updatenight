// What came after the newsletter's sign-up (#282): a reader who joined signed
// out connects the digest to their account, links that are old, used or
// changed, one reader per account in the database, and the script that links
// the readers from before. And the sign-up that said "Check your inbox" with
// no mail (#377): settings that cannot be read, and a mail service that drops
// the first try. feature-newsletter.scenes.mjs has the rest.

import assert from "node:assert/strict";
import { outbox } from "./feature-newsletter.outside.mjs";
import { switches as newsletter } from "./feature-newsletter.scenes.mjs";
import {
	askedWords,
	askFromAccount,
	changedTokens,
	confirmPage,
	forget,
	mailShot,
	mailsTo,
	mailTo,
	prepare as makePeople,
	oldToken,
	pause,
	post,
	reader,
	readers,
	runScript,
	signInAs,
	signUp,
	signUpInTrouble,
	subscribed,
	tokenIn,
} from "./feature-newsletter-confirm.steps.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const switches = {
	...newsletter,
	// Set but off: the server then makes the index and never sends an issue.
	NEWSLETTER_ENABLED: "false",
};

/** People as site["newsletter-confirm"]. */
export const prepare = makePeople;

const TOKEN_LINK = /https?:\/\/[^\s"<>]+token=/g;
const OPT_OUT = /unsubscribe|never send|newsletter\/preferences/i;
const ACCOUNT_ASKED =
	"Check your inbox, and open the link while you are signed in here.";
const READER_INDEX = "userId_one_reader_per_account";

const isConnect = (mail) =>
	mail.subject === "Connect the digest to your Update Night account";
const isConfirm = (mail) =>
	mail.subject === "Confirm your Update Night subscription";

/** What one view leaves for its next scene. */
const kept = {};

export const scenes = [
	{
		name: "connect",
		play: async ({ context, open, page, shot, site, view }) => {
			const { ids, people } = site["newsletter-confirm"];
			const { mira } = people;
			forget(mira.email);

			// Signed out: sign up and confirm. No account is on the reader.
			await open("/newsletter");
			const start = outbox.length;
			await signUp(page, mira.email);
			const first = await mailTo(mira.email, start, isConfirm);
			await open(confirmPage(tokenIn(first)));
			await page.getByText("You are subscribed").waitFor();
			const before = reader(mira.email);
			assert.equal(before.status, "active");
			assert.equal(before.userId, null, "linked without a session");

			// One mail in ten minutes, so the first one is an hour ago.
			const moved = mongoJson(`
				const then = new Date(Date.now() - 3600000);
				const row = db.newslettersubscribers.updateOne({ email: "${mira.email}" }, { $set: { confirmSentAt: then, confirmSends: [then] } });
				const box = db.newslettermailboxes.updateOne({ _id: "${mira.email}" }, { $set: { sends: [then] } });
				JSON.stringify([row.modifiedCount, box.modifiedCount]);
			`);
			assert.deepEqual(moved, [1, 1], "the first mail was not counted");

			// Signed in to the account with that address, not proven yet.
			await signInAs(context, mira);
			await open("/newsletter");
			const main = page.getByRole("main");
			await main
				.getByRole("button", { name: "Resend verification email" })
				.first()
				.waitFor();
			const field = main.getByRole("textbox", { name: "Email" }).first();
			assert.equal(await field.inputValue(), mira.email);
			await shot("1-field-of-account");
			const { from, mail } = await askFromAccount(
				{ page, shot },
				"2-asked",
				mira.email,
				isConnect
			);

			// Its own words, no way out for good, and one link.
			await mailShot(page, shot, "3-connect-mail", mail);
			for (const [part, words] of [
				["text", mail.text],
				["page", await page.innerText("body")],
			]) {
				for (const line of [
					"You already get the Update Night digest.",
					"An account with this address asked to connect it",
					"Open it while you are signed in to that account.",
					"Was that not you? Ignore this email. Your subscription stays as it is.",
				]) {
					assert.ok(words.includes(line), `the ${part} does not say "${line}"`);
				}
			}
			for (const source of [mail.text, mail.html]) {
				assert.doesNotMatch(source, OPT_OUT, "a way out in the mail");
				const links = source.match(TOKEN_LINK) ?? [];
				assert.ok(links.length > 0, "the mail has no link");
				for (const link of links) {
					assert.ok(link.includes("/newsletter/confirm?"), link);
				}
			}

			// The account page asks too. The answer is the same, no second mail.
			await open("/account");
			const email = page.locator("section[aria-labelledby='account-email']");
			const weekly = email.getByRole("switch", { name: "Weekly digest" });
			assert.equal(await weekly.getAttribute("aria-checked"), "false");
			await weekly.click();
			await email.getByRole("button", { exact: true, name: "Save" }).click();
			await email.getByText(ACCOUNT_ASKED).waitFor();
			await weekly.scrollIntoViewIfNeeded();
			await shot("4-asked-on-account");
			await pause(1500);
			const sent = mailsTo(mira.email, from).filter(isConnect);
			assert.equal(sent.length, 1, "a second mail within ten minutes");
			assert.equal(reader(mira.email).userId, null, "asking alone linked");

			// Opening the link signed in connects the digest.
			await open(confirmPage(tokenIn(mail)));
			await page.getByText("You are subscribed").waitFor();
			await shot("5-connected");
			const after = reader(mira.email);
			assert.equal(after.userId, ids[mira.email], "not linked to the account");
			assert.equal(after.status, "active");
			assert.equal(after.id, before.id, "a new reader was made");
			await main
				.getByRole("link", { name: "Read past issues" })
				.first()
				.click();
			await page.waitForURL("**/newsletter");
			await subscribed(page);
			await shot("6-newsletter");
			await page.reload();
			await subscribed(page);
			await open("/account");
			await weekly.waitFor();
			assert.equal(await weekly.getAttribute("aria-checked"), "true");
			await weekly.scrollIntoViewIfNeeded();
			await shot("7-account");
			kept[view.name] = { readerId: after.id, token: tokenIn(mail) };
		},
	},
	{
		// The scene signs people out while their page is still open, and that
		// page may ask for its saved list just then.
		expected: ["newsletter/confirm answered 400", "/api/library answered 401"],
		name: "links",
		play: async ({ context, open, page, shot, site, view }) => {
			const { ids, people } = site["newsletter-confirm"];
			const { mira, uma } = people;
			const used = kept[view.name];
			assert.ok(used, "the scene before made no link");

			// Used: it says the same again and changes nothing.
			await signInAs(context, mira);
			await open(confirmPage(used.token));
			await page.getByText("You are subscribed").waitFor();
			await shot("1-used-again");
			assert.equal(reader(mira.email).userId, ids[mira.email]);

			// Old: the page asks for the address, and a new mail works.
			const late = `confirm.late.${view.name}@example.com`;
			forget(late);
			mongo(
				`db.newslettersubscribers.insertOne({ email: "${late}", status: "pending", source: "site", weekly: true, daily: false, createdAt: new Date(), updatedAt: new Date() })`
			);
			const { id } = reader(late);
			await context.clearCookies();
			await open(confirmPage(oldToken(id)));
			await page.getByText("This confirmation link has expired").waitFor();
			await shot("2-expired", { fullPage: true });
			assert.equal(reader(late).status, "pending", "an old link confirmed");
			const from = outbox.length;
			await signUp(page, late);
			// The card no longer talks about the old link, until the field is back.
			const main = page.getByRole("main");
			const expired = main.getByText("This confirmation link has expired");
			await main.getByText("You asked for a new link").waitFor();
			assert.equal(await expired.count(), 0, "the card still says expired");
			await shot("3-asked-again");
			const mail = await mailTo(late, from, isConfirm);
			const token = tokenIn(mail);
			await main.getByRole("button", { name: "Try again" }).click();
			await expired.waitFor();

			// Changed: every part of it is signed.
			const changed = changedTokens(token, used.readerId);
			for (const [what, wrong] of Object.entries(changed)) {
				const answer = await post("/confirm", JSON.stringify({ token: wrong }));
				assert.equal(answer.status, 400, `${what} was taken`);
				assert.equal((await answer.json()).reason, "invalid", what);
			}
			await open(confirmPage(changed["a later end"]));
			await page.getByText("This confirmation link is not valid").waitFor();
			await shot("4-changed", { fullPage: true });
			assert.equal(reader(late).status, "pending", "a changed link confirmed");

			// The page of another site can post a form, but not JSON.
			for (const [route, body] of [
				["/confirm", { token }],
				["/subscribe", { email: late }],
			]) {
				for (const type of [
					"text/plain",
					"application/x-www-form-urlencoded",
				]) {
					const answer = await post(route, JSON.stringify(body), type);
					assert.equal(answer.status, 415, `${route} took ${type}`);
				}
			}
			assert.equal(reader(late).status, "pending", "a form confirmed");

			// In somebody else's account it confirms and connects nothing.
			await signInAs(context, uma);
			await open(confirmPage(token));
			await page.getByText("You are subscribed").waitFor();
			await shot("5-in-another-account");
			assert.equal(reader(late).status, "active");
			assert.equal(reader(late).userId, null, "linked to another account");

			// After leaving, the old link does not bring the reader back.
			const leave = await fetch(mail.headers["List-Unsubscribe"].slice(1, -1), {
				body: "List-Unsubscribe=One-Click",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
			});
			assert.equal(leave.status, 200, await leave.text());
			await context.clearCookies();
			await open(confirmPage(token));
			await page.getByText("This confirmation link is not valid").waitFor();
			await shot("6-after-leaving", { fullPage: true });
			assert.equal(reader(late).status, "unsubscribed");
		},
	},
	{
		name: "one-reader",
		play: async ({ context, open, page, shot, site }) => {
			const { ids, people } = site["newsletter-confirm"];
			const { mira } = people;
			const second = "confirm.second@example.com";
			const third = "confirm.third@example.com";
			forget(second, third);
			const found = mongoJson(`
				const userId = ObjectId("${ids[mira.email]}");
				const row = { status: "active", source: "site", weekly: true, daily: false, createdAt: new Date(), updatedAt: new Date() };
				const rule = db.newslettersubscribers.getIndexes().find((one) => one.name === "${READER_INDEX}");
				const out = { made: "taken", changed: "taken", unique: rule ? rule.unique === true : null };
				try {
					db.newslettersubscribers.insertOne({ ...row, email: "${second}", userId });
				} catch (error) {
					out.made = error.code + " " + error.message;
				}
				db.newslettersubscribers.insertOne({ ...row, email: "${third}" });
				try {
					db.newslettersubscribers.updateOne({ email: "${third}" }, { $set: { userId } });
				} catch (error) {
					out.changed = error.code + " " + error.message;
				}
				out.readers = db.newslettersubscribers.countDocuments({ userId });
				JSON.stringify(out);
			`);
			forget(second, third);
			assert.equal(found.unique, true, "the index is not there");
			for (const refusal of [found.made, found.changed]) {
				assert.ok(refusal.startsWith("11000 "), refusal);
				assert.ok(refusal.includes(READER_INDEX), refusal);
			}
			assert.equal(found.readers, 1);
			await signInAs(context, mira);
			await open("/newsletter");
			await subscribed(page);
			await shot("1-still-hers");
		},
	},
	{
		// The made-up answer of the settings; the worker would ask past it.
		context: { serviceWorkers: "block" },
		expected: ["/api/newsletter/me answered 503"],
		name: "no-settings",
		play: async ({ context, open, page, shot, site }) => {
			const { ids, people } = site["newsletter-confirm"];
			const { nell } = people;
			forget(nell.email);
			await signInAs(context, nell);
			const settings = /\/api\/newsletter\/me(\?|$)/;
			await page.route(settings, (route) =>
				route.fulfill({
					body: JSON.stringify({ error: "made-up", reason: "unavailable" }),
					contentType: "application/json",
					status: 503,
				})
			);
			const asked = [];
			page.on("request", (request) => {
				if (
					request.url().includes("/api/newsletter/") &&
					["POST", "PUT"].includes(request.method())
				) {
					asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
				}
			});
			const from = outbox.length;
			await open("/newsletter");
			const main = page.getByRole("main");
			const field = main.getByRole("textbox", { name: "Email" }).first();
			assert.equal(await field.inputValue(), nell.email);
			await main
				.getByRole("button", { name: "Get the digest" })
				.first()
				.click();
			const alert = main.getByRole("alert").filter({
				hasText:
					"We could not read your digest settings, so nothing has changed.",
			});
			await alert.waitFor();
			await shot("1-not-read");
			assert.equal(
				await main.getByText("Check your inbox").count(),
				0,
				"it promises a mail"
			);

			// Another try that fails says the same and still asks for nothing.
			await Promise.all([
				page.waitForResponse(settings),
				alert.getByRole("button", { name: "Try again" }).click(),
			]);
			await alert.waitFor();
			await pause(500);
			assert.deepEqual(asked, [], "it signed up without the settings");
			assert.equal(reader(nell.email), undefined, "a reader was made");

			// The settings are back: the same button signs her up.
			await page.unroute(settings);
			await alert.getByRole("button", { name: "Try again" }).click();
			await subscribed(page);
			await main.getByText("You're in.").first().waitFor();
			await shot("2-tried-again");
			assert.deepEqual(asked, ["PUT /api/newsletter/me"]);
			assert.equal(reader(nell.email).status, "active");
			assert.equal(reader(nell.email).userId, ids[nell.email]);
			assert.equal(mailsTo(nell.email, from).length, 0);
			await page.reload();
			await subscribed(page);
		},
	},
	{
		name: "dropped",
		play: async ({ open, page, shot, view }) => {
			const down = `confirm.down.${view.name}@example.com`;
			const lost = `confirm.lost.${view.name}@example.com`;
			const listed = `confirm.listed.${view.name}@example.com`;
			forget(down, lost, listed);

			// The first try fails, or its answer is lost: one more, one mail.
			await open("/newsletter");
			const words = await signUpInTrouble(page, down, "down");
			await shot("1-second-try");
			await open("/newsletter");
			assert.equal(await signUpInTrouble(page, lost, "lost"), words);

			// Somebody who is on the list reads the same and gets no mail.
			mongo(
				`db.newslettersubscribers.insertOne({ email: "${listed}", status: "active", source: "site", weekly: true, daily: false, confirmedAt: new Date(), createdAt: new Date(), updatedAt: new Date() })`
			);
			const from = outbox.length;
			await open("/newsletter");
			await signUp(page, listed);
			assert.equal(await askedWords(page), words, "it tells who is listed");
			await shot("2-on-the-list");
			const said = [];
			// The hour of sign-ups is counted again from here.
			mongo("db.public_write_budgets.deleteMany({})");
			for (const email of [listed, down]) {
				const answer = await post("/subscribe", JSON.stringify({ email }));
				said.push([answer.status, await answer.text()]);
			}
			assert.deepEqual(said[0], said[1], "the answer tells who is listed");
			await pause(1000);
			assert.equal(mailsTo(listed, from).length, 0);
			assert.equal(mailsTo(down, from).length, 0, "a mail too many");
		},
	},
	{
		name: "script",
		play: async ({ context, open, page, shot, site, view }) => {
			const { ids, people } = site["newsletter-confirm"];
			const { hana, uma, vera } = people;
			const nobody = "confirm.nobody@example.com";
			const old = "confirm.hana.old@example.com";
			const all = [vera.email, uma.email, hana.email, nobody, old];
			forget(...all);
			mongo(`
				const now = new Date();
				const row = { status: "active", source: "site", weekly: true, daily: false, confirmedAt: now, createdAt: now, updatedAt: now };
				for (const email of ${JSON.stringify(all)}) {
					db.newslettersubscribers.insertOne(email === "${old}" ? { ...row, email, userId: ObjectId("${ids[hana.email]}") } : { ...row, email });
				}
			`);
			const before = readers(...all);
			assert.equal(Object.keys(before).length, all.length);

			const wrong = runScript("--aply");
			assert.equal(wrong.status, 1, "a wrong word was not refused");

			// Without --apply it counts. Other features have readers too, so
			// the counts are at least what this scene made.
			const dry = runScript();
			assert.equal(dry.status, 0, dry.words);
			assert.ok(dry.head.startsWith("Database real_site, dry run"), dry.head);
			for (const name of [
				"linked",
				"unverified",
				"noAccount",
				"accountHasReader",
			]) {
				assert.ok(dry.counts[name] >= 1, `${name}: ${dry.words}`);
			}
			assert.ok(!dry.words.includes("@"), "it printed an address");
			assert.deepEqual(readers(...all), before, "the dry run wrote");

			const applied = runScript("--apply");
			assert.equal(applied.status, 0, applied.words);
			assert.ok(applied.head.endsWith("real_site, applying"), applied.head);
			assert.ok(applied.counts.linked >= 1, applied.words);
			const linked = {
				...before,
				[vera.email]: { ...before[vera.email], userId: ids[vera.email] },
			};
			assert.deepEqual(readers(...all), linked, "it linked other readers");

			const again = runScript("--apply");
			assert.equal(again.status, 0, again.words);
			assert.deepEqual(readers(...all), linked, "a second run changed more");
			console.log(
				`link-digest-readers ${view.name}:\n${dry.words}${applied.words}${again.words}`
			);

			await signInAs(context, vera);
			await open("/newsletter");
			await subscribed(page);
			await shot("1-linked-member");
		},
	},
];
