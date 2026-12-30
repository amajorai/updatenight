// The off switches of the mails about a new follower and a reply (#167): the
// switches in the settings, one mail for each event while its switch is on and
// none while it is off, how the mails look, and the way out in them without
// signing in. The bad link and the one-click button of mail programs are in
// feature-newsletter.scenes.mjs.
// Mail only goes to the made-up service (feature-newsletter.outside.mjs). All
// features share its outbox, so everything here looks at its own people only.

import assert from "node:assert/strict";
import { MAIL_HOST, outbox } from "./feature-newsletter.outside.mjs";
import { WEB } from "./real-site.stack.mjs";

const VIEW_NAMES = ["1440-light", "1440-dark", "390-light", "390-dark"];
/** Long enough for a mail that must not come. */
const QUIET_MS = 2000;
const SETTLE_MS = 700;
const LONG_LINK = `https://example.com/${"a-long-address-without-any-space-".repeat(4)}end.html`;
const FAILED = "That did not work. Please try again.";
const HREF = /href="(http:\/\/localhost:300[01]\/[^"]*)"/g;
const LOGIN = /\/login/;
const SPACES = /\s+/g;
const KINDS = {
	follow: {
		ask: "You will no longer get an email when someone follows you.",
		label: "New followers",
		off: "You no longer get an email when someone follows you.",
		subject: "followed you on Update Night",
	},
	reply: {
		ask: "You will no longer get an email when someone replies to your post.",
		label: "Replies to your posts",
		off: "You no longer get an email when someone replies to your post.",
		subject: "replied to your post",
	},
};

export const switches = {
	EMAIL_ALERTS_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: "made-up-secret-only-for-the-test-site-00",
	USESEND_API_KEY: "made-up",
	USESEND_URL: `https://${MAIL_HOST}`,
};

/** One member with a post for every view, and three who write to them. */
export async function prepare(site) {
	const Person = site.people.ada.constructor;
	const join = async (name, handle, more) => {
		const person = new Person(name, handle);
		await person.join();
		await person.profile(more);
		return person;
	};
	const owners = {};
	for (const view of VIEW_NAMES) {
		const person = await join("Olive Marsh", `olive-${view}`);
		const made = await person.call("POST", "/community/feed", {
			body: "Which logs do you read first when an agent stops?",
			tags: ["agents"],
			type: "discussion",
		});
		assert.ok(made?.id, `no post for ${view}`);
		owners[view] = { person, post: made.id };
	}
	return {
		ivy: await join("Ivy Stone", "ivy-stone-mails"),
		noa: await join("Noa Reed", "noa-reed-mails"),
		owners,
		wolf: await join(
			"Wolfeschlegelsteinhausen Featherstone-Worthington",
			"wolf-featherstone",
			{
				headline:
					"Builds small tools for people who read very long logs at night, and writes about every one of them",
			}
		),
	};
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The mails of one kind that went to this member after `from`. */
const mailsOf = (person, kind, from) =>
	outbox
		.slice(from)
		.filter(
			(mail) =>
				JSON.stringify(mail.to).includes(`"${person.email}"`) &&
				mail.subject.endsWith(KINDS[kind].subject)
		);

/** The one mail of this kind: it comes, and no second one after it. */
async function oneMail(person, kind, from) {
	for (let tries = 0; tries < 60; tries += 1) {
		if (mailsOf(person, kind, from).length > 0) {
			break;
		}
		await pause(250);
	}
	await pause(QUIET_MS);
	const mails = mailsOf(person, kind, from);
	assert.equal(mails.length, 1, `${mails.length} ${kind} mails, not one`);
	return mails[0];
}

/** Called after `oneMail` of the other kind, so there was time to send. */
const noMail = (person, kind, from) =>
	assert.equal(
		mailsOf(person, kind, from).length,
		0,
		`a ${kind} mail went out while its switch is off`
	);

const follow = (from, to) => from.call("PUT", `/follows/person/${to.handle}`);

async function reply(from, post, body) {
	const made = await from.call("POST", "/community/feed", {
		body,
		replyToId: post,
		tags: ["agents"],
		type: "discussion",
	});
	assert.ok(made?.id, `${from.handle} could not reply`);
	return made.id;
}

async function isOn(person) {
	const { types } = (await person.call("GET", "/alerts/me")).email;
	return { follow: types.follow, reply: types.reply };
}

const addressesIn = (mail) =>
	[...mail.html.matchAll(HREF)].map(([, href]) =>
		href.replaceAll("&amp;", "&")
	);

/** The path of the link in a mail that starts with `start`. */
function linkIn(mail, start) {
	const found = addressesIn(mail).find((one) =>
		one.startsWith(`${WEB}${start}`)
	);
	assert.ok(found, `no link to ${start} in "${mail.subject}"`);
	return found.slice(WEB.length);
}

const signIn = (context, person) =>
	context.addCookies(
		[...person.cookies].map(([name, value]) => ({ name, url: WEB, value }))
	);

/** The switch of one kind of mail in the settings, on or off. */
const switchOf = (page, kind, checked) =>
	page
		.getByRole("region", { exact: true, name: "Alerts" })
		.getByRole("heading", { exact: true, name: "Email" })
		.locator("..")
		.getByRole("switch", { checked, name: KINDS[kind].label });

async function reload(page) {
	await page.reload();
	await page.waitForTimeout(SETTLE_MS);
}

/** A switch only changes once the server has saved it. */
async function flip(page, kind, to) {
	await switchOf(page, kind, !to).click();
	await switchOf(page, kind, to).waitFor();
}

export const scenes = [
	{
		// A page with a service worker sends past `route` in WebKit.
		context: { serviceWorkers: "block" },
		name: "settings",
		play: async ({ context, open, page, shot, site, view }) => {
			const { person } = site["alert-mails"].owners[view.name];
			await signIn(context, person);
			await open("/account");
			// A new member gets both.
			await switchOf(page, "follow", true).waitFor();
			await switchOf(page, "reply", true).waitFor();
			await switchOf(page, "reply", true).scrollIntoViewIfNeeded();
			await shot("1-settings-both-on");

			// The server cannot be reached: the switch stays and the page says so.
			const types = "**/api/alerts/email/types";
			await page.route(types, (route) => route.abort());
			await switchOf(page, "follow", true).click();
			await page.getByText(FAILED).waitFor();
			await switchOf(page, "follow", true).waitFor();
			await shot("2-settings-not-saved");
			await page.unroute(types);

			await flip(page, "follow", false);
			assert.equal(await page.getByText(FAILED).count(), 0);
			await reload(page);
			await switchOf(page, "follow", false).waitFor();
			await switchOf(page, "reply", true).waitFor();
			await switchOf(page, "reply", true).scrollIntoViewIfNeeded();
			await shot("3-settings-follow-off-after-reload");

			// The other one, with the keyboard.
			await switchOf(page, "reply", true).focus();
			await page.keyboard.press("Space");
			await switchOf(page, "reply", false).waitFor();
			await reload(page);
			await switchOf(page, "follow", false).waitFor();
			await switchOf(page, "reply", false).waitFor();
			assert.deepEqual(await isOn(person), { follow: false, reply: false });
			await switchOf(page, "reply", false).scrollIntoViewIfNeeded();
			await shot("4-settings-both-off-after-reload");

			await flip(page, "follow", true);
			await flip(page, "reply", true);
			await reload(page);
			await switchOf(page, "follow", true).waitFor();
			await switchOf(page, "reply", true).waitFor();
			assert.deepEqual(await isOn(person), { follow: true, reply: true });
		},
	},
	{
		// Signed out: the mails as a mail program shows them, and where they lead.
		name: "mails",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { owners, wolf } = site["alert-mails"];
			const mine = owners[view.name];
			const { person, post } = mine;
			// Also when the scene of the settings stopped half way.
			await person.call("PUT", "/alerts/email/types", {
				types: { follow: true, reply: true },
			});
			const from = outbox.length;
			await follow(wolf, person);
			const followMail = await oneMail(person, "follow", from);
			// Leaving and following again on the same day is not news.
			await wolf.call("DELETE", `/follows/person/${person.handle}`);
			await follow(wolf, person);
			const answer = await reply(
				wolf,
				post,
				`Thanks [@${person.name}](user://${person.handle}), **the last ten lines**. More here: ${LONG_LINK} (${stamp})`
			);
			const replyMail = await oneMail(person, "reply", from);
			assert.equal(mailsOf(person, "follow", from).length, 1);
			mine.mails = { follow: followMail, reply: replyMail };

			for (const [kind, mail] of Object.entries(mine.mails)) {
				assert.equal(
					mail.headers["List-Unsubscribe-Post"],
					"List-Unsubscribe=One-Click"
				);
				assert.ok(linkIn(mail, "/alerts/unsubscribe?token="));
				await page.setContent(mail.html);
				await page.getByRole("link", { name: "Turn these off" }).waitFor();
				await shot(`5-mail-${kind}`, { fullPage: true });
			}
			// The words of the reply, not the marks the composer saves.
			for (const body of [replyMail.html, replyMail.text]) {
				const words = body.replace(SPACES, " ");
				assert.ok(words.includes(`@${person.name}, the last ten lines.`), body);
				assert.ok(words.includes("Their reply to your post"), body);
				assert.ok(!body.includes("user://"), "the mail shows a saved mention");
			}

			await open(linkIn(replyMail, `/posts/${answer}`));
			await page.getByText("the last ten lines").first().waitFor();
			await shot("6-thread-from-mail");
			await open(linkIn(followMail, `/people/${wolf.handle}`));
			await page.getByRole("heading", { name: wolf.name }).first().waitFor();
			await shot("7-profile-from-mail");
		},
	},
	{
		// A mail scanner opens every address in a mail, some of them in a browser.
		name: "scanner",
		play: async ({ open, page, site, view }) => {
			const { mails, person } = site["alert-mails"].owners[view.name];
			for (const mail of Object.values(mails)) {
				const oneClick = mail.headers["List-Unsubscribe"].slice(1, -1);
				for (const address of new Set([...addressesIn(mail), oneClick])) {
					for (const method of ["HEAD", "GET"]) {
						const answer = await fetch(address, {
							headers: { Connection: "close" },
							method,
						});
						await answer.text();
						assert.ok(
							answer.ok,
							`${method} ${new URL(address).pathname.slice(0, 24)}: ${answer.status}`
						);
					}
				}
				await open(linkIn(mail, "/alerts/unsubscribe"));
				await page.getByRole("button", { name: "Turn off" }).waitFor();
				await page.waitForTimeout(QUIET_MS);
			}
			assert.deepEqual(
				await isOn(person),
				{ follow: true, reply: true },
				"opening the links turned mails off"
			);
		},
	},
	{
		// Signed out, from the mail about a follower.
		// A page with a service worker sends past `route` in WebKit.
		context: { serviceWorkers: "block" },
		name: "follow-off",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { ivy, owners } = site["alert-mails"];
			const { mails, person, post } = owners[view.name];
			const link = linkIn(mails.follow, "/alerts/unsubscribe");
			await open(link);
			await page.getByText(KINDS.follow.ask).waitFor();
			await page.waitForURL((url) => !url.search.includes("token"));
			await shot("8-follow-ask");

			const call = "**/api/alerts/email/unsubscribe";
			await page.route(call, (route) => route.abort());
			await page.getByRole("button", { name: "Turn off" }).click();
			await page.getByText(FAILED).waitFor();
			await shot("9-follow-not-saved");
			await page.unroute(call);

			await page.getByRole("button", { name: "Turn off" }).click();
			await page.getByText("These emails are off").waitFor();
			await page.getByText(KINDS.follow.off).waitFor();
			await shot("10-follow-off");
			assert.deepEqual(await isOn(person), { follow: false, reply: true });

			const from = outbox.length;
			await follow(ivy, person);
			await reply(ivy, post, `I start with the first error. ${stamp}`);
			await oneMail(person, "reply", from);
			noMail(person, "follow", from);

			await page.reload();
			await page.getByText("Open this page from your email").waitFor();
			await shot("11-after-reload");
			// The link of an old mail still says how it is.
			await open(link);
			await page.getByText("These emails are off").waitFor();
			await page
				.getByRole("main")
				.getByRole("link", { name: "your account" })
				.click();
			await page.waitForURL(LOGIN);
		},
	},
	{
		// Signed out, from the mail about a reply; follower mails are on again.
		name: "reply-off",
		play: async ({ open, page, shot, site, stamp, view }) => {
			const { noa, owners } = site["alert-mails"];
			const { mails, person, post } = owners[view.name];
			await person.call("PUT", "/alerts/email/types", {
				types: { follow: true },
			});
			await open(linkIn(mails.reply, "/alerts/unsubscribe"));
			await page.getByText(KINDS.reply.ask).waitFor();
			await shot("12-reply-ask");
			await page.getByRole("button", { name: "Turn off" }).click();
			await page.getByText("These emails are off").waitFor();
			await page.getByText(KINDS.reply.off).waitFor();
			await shot("13-reply-off");
			assert.deepEqual(await isOn(person), { follow: true, reply: false });

			const from = outbox.length;
			await reply(noa, post, `I read the tool calls. ${stamp}`);
			await follow(noa, person);
			await oneMail(person, "follow", from);
			noMail(person, "reply", from);
		},
	},
	{
		name: "on-again",
		play: async ({ context, open, page, shot, site, stamp, view }) => {
			const { noa, owners } = site["alert-mails"];
			const { person, post } = owners[view.name];
			await signIn(context, person);
			await open("/account");
			// The settings show what the link in the mail did.
			await switchOf(page, "follow", true).waitFor();
			await switchOf(page, "reply", false).waitFor();
			await switchOf(page, "reply", false).scrollIntoViewIfNeeded();
			await shot("14-settings-after-the-link");
			await flip(page, "reply", true);
			const from = outbox.length;
			await reply(noa, post, `And what do you read last? ${stamp}`);
			await oneMail(person, "reply", from);
		},
	},
];
