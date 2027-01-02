// The newsletter (#169) and the off switches of the alert mails (#167): sign
// up, confirm, the archive and one issue, the choices, and every way out.
// Mail only goes to the made-up service (feature-newsletter.outside.mjs).

import assert from "node:assert/strict";
import { MAIL_HOST, outbox } from "./feature-newsletter.outside.mjs";
import { BUCKET, PHOTOS } from "./feature-photos.outside.mjs";
import { API, mongo, mongoJson } from "./real-site.stack.mjs";

const LEAVE_BUTTON = /Unsubscribe|Never send/;
const REPLY_SWITCH = /repl/i;

export const switches = {
	EMAIL_ALERTS_ENABLED: "true",
	NEWSLETTER_FOR_YOU_ENABLED: "true",
	NEWSLETTER_PUBLIC_API_URL: API,
	NEWSLETTER_PUBLIC_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: "made-up-secret-only-for-the-test-site-00",
	NEWSLETTER_USESEND_API_KEY: "made-up",
	NEWSLETTER_WRITER: "rules",
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_BUCKET: BUCKET,
	R2_PUBLIC_URL: PHOTOS,
	R2_SECRET_ACCESS_KEY: "made-up",
	USESEND_API_KEY: "made-up",
	USESEND_URL: `https://${MAIL_HOST}`,
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const slugOf = (view) => view.name.replace("-", ".");

/** The first mail after `from` that goes to the address and fits. */
async function mailTo(address, from, fits = () => true) {
	for (let tries = 0; tries < 60; tries += 1) {
		const found = outbox
			.slice(from)
			.find((one) => JSON.stringify(one.to).includes(address) && fits(one));
		if (found) {
			return found;
		}
		await pause(250);
	}
	throw new Error(`no mail to ${address}`);
}

/** The path and query of the first link of a mail to one of our pages. */
function linkIn(mail, page) {
	const found = `${mail.text} ${mail.html}`.match(
		new RegExp(`http://localhost:3001(${page}\\?token=[\\w.%-]+)`)
	);
	assert.ok(found, `no ${page} link in "${mail.subject}"`);
	return found[1];
}

const reader = (email) =>
	mongoJson(
		`JSON.stringify(db.newslettersubscribers.findOne({ email: "${email}" }, { _id: 0, status: 1, weekly: 1, forYou: 1 }))`
	);

/** A picture of a mail as a mail program would show it. */
async function mailShot(page, shot, name, mail) {
	await page.setContent(mail.html);
	await shot(name, { fullPage: true });
}

const links = {};

/** The banners of issues on a page, also through the image route of Next. */
const BANNER = ["/newsletter/", "%2Fnewsletter%2F"]
	.map((folder) => `img[src*="${folder}"]`)
	.join(", ");

/** Waits until the first banner on the page has loaded, and shows it. */
async function bannerOn(place) {
	const banner = place.locator(BANNER).first();
	await banner.waitFor();
	await banner.scrollIntoViewIfNeeded();
	const width = await banner.evaluate(async (image) => {
		await image.decode();
		return image.naturalWidth;
	});
	assert.ok(width > 0, "the banner has no picture");
	return banner;
}

/** The feed, the past issues and the issue on a tablet too, upright. */
async function onTablet({ open, page, shot }, issue) {
	const before = page.viewportSize();
	await page.setViewportSize({ height: 1180, width: 820 });
	for (const [name, address] of [
		["feed", "/"],
		["archive", "/newsletter"],
		["issue", issue],
	]) {
		await open(address);
		await bannerOn(page.getByRole("main"));
		await shot(`7-tablet-${name}`);
	}
	await page.setViewportSize(before);
}

async function signUp(page, address) {
	const field = page.getByRole("main").getByRole("textbox", { name: "Email" });
	await field.first().fill(address);
	await field.first().press("Enter");
	await page.getByText("Check your inbox to confirm").first().waitFor();
}

/** While the page loads, its text can be there twice, once out of sight. */
const linkNeeded = (page) =>
	page
		.getByText("Open this page from your email")
		.filter({ visible: true })
		.first()
		.waitFor();

export const scenes = [
	{
		name: "archive-empty",
		play: async ({ open, shot }) => {
			mongo("db.newsletterissues.deleteMany({})");
			await open("/newsletter");
			await shot("1-empty", { fullPage: true });
		},
	},
	{
		expected: ["answered 400"],
		name: "signed-out",
		play: async ({ open, page, shot, view }) => {
			const address = `reader.${slugOf(view)}@example.com`;
			await open("/newsletter");
			let from = outbox.length;
			await signUp(page, address);
			await shot("1-check-inbox");
			await page.getByRole("button", { name: "Try again" }).click();
			await shot("2-field-back");
			const confirm = await mailTo(address, from);
			await mailShot(page, shot, "3-confirm-mail", confirm);
			assert.equal(reader(address).status, "pending");
			await open(linkIn(confirm, "/newsletter/confirm"));
			await page.getByText("You are subscribed").waitFor();
			await shot("4-confirmed");
			assert.equal(reader(address).status, "active");
			assert.ok(!page.url().includes("token"), page.url());
			await page.reload();
			await linkNeeded(page);
			await shot("5-reloaded");
			await open("/newsletter/confirm?token=made-up");
			await page.getByText("is not valid").first().waitFor();
			await shot("6-bad-link", { fullPage: true });
			links[view.name] = {
				address,
				leave: linkIn(confirm, "/newsletter/unsubscribe"),
			};

			// Somebody who never asked says no from the confirmation mail.
			const stranger = `stranger.${slugOf(view)}@example.com`;
			await open("/newsletter");
			from = outbox.length;
			await signUp(page, stranger);
			const unasked = await mailTo(stranger, from);
			await open(linkIn(unasked, "/newsletter/unsubscribe"));
			await page.getByRole("button", { name: "Never send" }).waitFor();
			await shot("7-never-send");
			await page.getByRole("button", { name: "Never send" }).click();
			await page.getByText("We will not write to this address").waitFor();
			await shot("8-refused");
		},
	},
	{
		as: "root",
		// Playwright looks at the service worker in the closed frame of the
		// preview, which has none.
		expected: ["lacks the 'allow-same-origin' flag"],
		name: "banner",
		play: async ({ open, page, shot, site }) => {
			const made = await site.people.root.call(
				"POST",
				"/admin/newsletter/issues/draft",
				{ kind: "weekly" }
			);
			await open(`/admin/newsletter/issues/${made.issueId}`);
			const first = await (await bannerOn(page)).getAttribute("src");
			await shot("1-banner", { fullPage: true });
			await page.getByRole("button", { name: "Make again" }).click();
			await page.getByText("New banner made").first().waitFor();
			await page.waitForFunction(
				([found, old]) => document.querySelector(found)?.src !== old,
				[BANNER, first]
			);
			await bannerOn(page);
			await shot("2-made-again", { fullPage: true });
		},
	},
	{
		name: "issues",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { root } = site.people;
			const made = await root.call("POST", "/admin/newsletter/issues/draft", {
				kind: "weekly",
			});
			assert.ok(made?.issueId, `no draft ${stamp}`);
			mongo(`
				const one = db.newsletterissues.findOne({ status: { $ne: "sent" } });
				db.newsletterissues.updateOne({ _id: one._id }, { $set: { status: "sent", sentAt: new Date() } });
				for (let at = 1; at <= 25; at += 1) {
					const day = new Date(Date.now() - at * 7 * 86400000);
					const key = day.toISOString().slice(0, 10);
					db.newsletterissues.insertOne({ ...one, _id: new ObjectId(), periodKey: key, slug: "weekly-old-" + at, status: "sent", sentAt: day, content: { ...one.content, subject: at === 1 ? "A very long subject about agents that read logs, tools that say what went wrong and everything else this week" : "Older made-up issue " + at } });
				}
			`);
			await open("/newsletter");
			await bannerOn(page.getByRole("list", { name: "Past issues" }));
			await shot("1-archive", { fullPage: true });
			await page.getByRole("button", { name: "Load more" }).click();
			await page
				.getByRole("link", { name: "Older made-up issue 25" })
				.waitFor();
			await shot("2-more");
			await page
				.getByRole("list", { name: "Past issues" })
				.locator("a")
				.first()
				.click();
			await page.getByRole("link", { name: "All issues" }).waitFor();
			await bannerOn(page.getByRole("main"));
			await shot("3-issue", { fullPage: true });
			const issue = new URL(page.url()).pathname;
			const shared = await page
				.locator('meta[property="og:image"]')
				.first()
				.getAttribute("content");
			assert.ok(shared.startsWith(`${PHOTOS}/newsletter/`), shared);
			await page.goBack();
			await page.getByRole("list", { name: "Past issues" }).waitFor();
			await shot("4-back");
			await open("/");
			await bannerOn(page.getByRole("main"));
			await shot("6-feed");
			if (view.width > 1000) {
				await onTablet({ open, page, shot }, issue);
			}

			// The test mail's links are for root's own subscription, so there
			// has to be one; the view before has unsubscribed it.
			await root.call("PUT", "/newsletter/me", { daily: false, weekly: true });
			const from = outbox.length;
			await root.call("POST", `/admin/newsletter/issues/${made.issueId}/test`);
			const mail = await mailTo(root.email, from, (one) => one.headers);
			await mailShot(page, shot, "5-issue-mail", mail);
			await bannerOn(page);
			assert.ok(mail.html.includes(`${PHOTOS}/newsletter/`), "no banner");
			links[view.name] ??= {};
			links[view.name].oneClick = mail.headers["List-Unsubscribe"].slice(1, -1);
			links[view.name].testSettings = linkIn(mail, "/newsletter/preferences");
		},
	},
	{
		name: "leave",
		play: async ({ open, page, shot, view }) => {
			const { address, leave } = links[view.name];
			await open(leave);
			await page.getByRole("button", { name: "Unsubscribe" }).waitFor();
			await shot("1-ask");
			assert.equal(reader(address).status, "active", "opening unsubscribed");
			await page.getByRole("button", { name: "Unsubscribe" }).focus();
			await page.keyboard.press("Enter");
			await page.getByText("You are unsubscribed").waitFor();
			await shot("2-left");
			assert.equal(reader(address).status, "unsubscribed");
			await page
				.getByRole("link", { name: "Open your email settings" })
				.click();
			await page.getByText("Choose what Update Night sends").waitFor();
			await shot("3-settings");
			await page.getByRole("switch", { name: "Weekly digest" }).click();
			await page.getByRole("button", { name: "Save" }).click();
			await page.getByRole("status").first().waitFor();
			await shot("4-back-again");
			assert.equal(reader(address).status, "active");
			await page.getByRole("switch", { name: "Weekly digest" }).click();
			await page.getByRole("button", { name: "Save" }).click();
			await page.getByRole("status").first().waitFor();
			await shot("5-all-off");
			await page.goBack();
			await shot("6-after-back");
			await page.reload();
			await linkNeeded(page);
		},
	},
	{
		name: "one-click",
		play: async ({ open, page, shot, view }) => {
			const { oneClick, testSettings } = links[view.name];
			// A scanner or a mail program without one-click only opens it.
			await open(testSettings);
			await page.getByText("Choose what Update Night sends").waitFor();
			await shot("1-settings-from-mail");
			await page.goto(oneClick);
			await page.getByRole("button", { name: LEAVE_BUTTON }).waitFor();
			await shot("2-opened");
			const posted = await fetch(oneClick, {
				body: "List-Unsubscribe=One-Click",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
			});
			assert.equal(posted.status, 200, await posted.text());
			await page.goto(oneClick);
			await page.getByText("unsubscribed").first().waitFor();
			await shot("3-after");
		},
	},
	{
		as: "ada",
		name: "member",
		play: async ({ open, page, shot, view }) => {
			mongo(
				'db.newslettersubscribers.deleteMany({ email: "ada@example.com" })'
			);
			await open("/newsletter");
			await page
				.getByRole("main")
				.getByRole("textbox", { name: "Email" })
				.first()
				.waitFor();
			await shot("1-prefilled");
			await page
				.getByRole("main")
				.getByRole("button", { name: "Get the digest" })
				.first()
				.click();
			await page.getByText("You're in.").first().waitFor();
			await shot("2-joined", { fullPage: true });
			assert.equal(reader("ada@example.com").status, "active");
			await page
				.getByRole("main")
				.getByRole("link", { name: "Manage" })
				.first()
				.click();
			const forYou = page.getByRole("switch", { name: "For You" });
			await forYou.waitFor();
			await forYou.scrollIntoViewIfNeeded();
			await shot("3-account");
			await forYou.click();
			await page.getByRole("button", { name: "Save", exact: true }).click();
			await page.getByText("Saved.", { exact: true }).waitFor();
			await shot("4-for-you");
			await shot("4b-account-whole", { fullPage: true });
			await open("/newsletter");
			await page.getByRole("button", { name: "Unsubscribe" }).first().waitFor();
			await shot("5-subscribed");
			await page.getByRole("button", { name: "Unsubscribe" }).first().click();
			await page.getByText("You're unsubscribed.").first().waitFor();
			await shot("6-left");

			// Another address of a member is confirmed by mail.
			const other = `ada.other.${slugOf(view)}@example.com`;
			const from = outbox.length;
			await signUp(page, other);
			await shot("7-other-address");
			const mail = await mailTo(other, from);
			await open(linkIn(mail, "/newsletter/confirm"));
			await page.getByText("You are subscribed").waitFor();
			await shot("8-other-confirmed");
		},
	},
	{
		as: "ada",
		name: "alert-switches",
		play: async ({ open, page, shot, site }) => {
			await site.people.ada.call("PUT", "/alerts/email/types", {
				types: { follow: true, reply: true },
			});
			await open("/account");
			const reply = page.getByRole("switch", { name: REPLY_SWITCH });
			await reply.waitFor();
			await reply.scrollIntoViewIfNeeded();
			await shot("1-switches");
			await reply.click();
			await page.waitForTimeout(1500);
			await shot("2-reply-off");
			await page.reload();
			await reply.waitFor();
			assert.equal(await reply.getAttribute("aria-checked"), "false");
		},
	},
	{
		expected: ["answered 400"],
		name: "alert-mails",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { ada, bo, cy } = site.people;
			await ada.call("PUT", "/alerts/email/types", {
				types: { follow: true, reply: true },
			});
			const reply = (words) =>
				bo.call("POST", "/community/feed", {
					body: words,
					replyToId: site.post,
					tags: ["agents"],
					type: "discussion",
				});
			let from = outbox.length;
			await reply(`Which logs do you read first? ${stamp}`);
			const mail = await mailTo(ada.email, from);
			await mailShot(page, shot, "1-reply-mail", mail);
			const off = async () =>
				(await ada.call("GET", "/alerts/me")).email.types.reply === false;
			await open(linkIn(mail, "/alerts/unsubscribe"));
			await page.getByRole("button", { name: "Turn off" }).waitFor();
			await shot("2-ask");
			assert.ok(!(await off()), "opening the page turned the mails off");
			await page.getByRole("button", { name: "Turn off" }).click();
			await page.getByText("These emails are off").waitFor();
			await shot("3-off");
			assert.ok(await off(), "the button did not turn them off");
			from = outbox.length;
			await reply(`And now? ${stamp}`);
			await pause(2000);
			// Other features write to the same outbox at the same time.
			const late = outbox
				.slice(from)
				.filter((one) => JSON.stringify(one.to).includes(ada.email))
				.filter((one) => one.subject.includes("replied to your post"));
			assert.equal(late.length, 0, "a mail went out while off");

			await ada.call("PUT", "/alerts/email/types", { types: { reply: true } });
			from = outbox.length;
			await reply(`One click. ${stamp}`);
			const second = await mailTo(ada.email, from);
			const url = second.headers["List-Unsubscribe"].slice(1, -1);
			await page.goto(url);
			await page.getByRole("button", { name: "Turn off" }).waitFor();
			// The page takes the token out of its address, as a navigation.
			await page.waitForTimeout(1500);
			assert.ok(!(await off()), "a GET of the one-click address turned off");
			const posted = await fetch(url, {
				body: "List-Unsubscribe=One-Click",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				method: "POST",
			});
			assert.equal(posted.status, 200, await posted.text());
			assert.ok(await off(), "one click did not turn them off");

			if (view.name === "1440-light") {
				from = outbox.length;
				await cy.call("PUT", "/follows/person/ada");
				const follow = await mailTo(ada.email, from);
				await open(linkIn(follow, "/alerts/unsubscribe"));
				await page.getByRole("button", { name: "Turn off" }).click();
				await page.getByText("when someone follows you").waitFor();
				await shot("4-follow-off");
			}
			await open("/alerts/unsubscribe?token=made-up");
			await page.getByText("is not valid").waitFor();
			await shot("5-bad-link");
		},
	},
];
