// The digest card of the home page and the same form in the footer, on the
// newsletter page and under an issue (#713): every state has one left and one
// right edge and one small line under the field. The rest of the newsletter
// is in feature-newsletter.scenes.mjs.

import assert from "node:assert/strict";
import {
	cardOf,
	cardShot,
	checkEdges,
	checkOneRow,
	footerOf,
	issueAddress,
	MAIN_FORM,
	settings,
} from "./feature-digest-card.steps.mjs";
import { switches as newsletter } from "./feature-newsletter.scenes.mjs";
import { forget, signInAs } from "./feature-newsletter-confirm.steps.mjs";
import { mongo } from "./real-site.stack.mjs";

export const switches = newsletter;

/** It needs an issue, and another feature empties the archive. */
export const alone = true;

const SUBSCRIBE = /\/api\/newsletter\/subscribe(\?|$)/;
const VERIFY_MAIL = /\/api\/auth\/send-verification-email/;
const RESEND = "Resend verification email";
const TERMS = "By joining, you agree to our";
const UNVERIFIED = "Your email isn't verified.";

/** A member with a proven address, and one without, as site["digest-card"]. */
export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const people = {
		ina: new Person("Ina Proven", "digest-ina"),
		udo: new Person("Udo Unproven", "digest-udo"),
	};
	for (const person of Object.values(people)) {
		await person.join();
	}
	mongo(
		`db.user.updateOne({ email: "${people.udo.email}" }, { $set: { emailVerified: false } })`
	);
	await people.udo.signIn();
	return people;
}

const button = (place, name) => place.getByRole("button", { name }).first();
const answer = (status, body) => (route) =>
	route.fulfill({
		body: JSON.stringify(body),
		contentType: "application/json",
		status,
	});

/** One note under the field: the terms or the unverified email, never both. */
async function oneNote(place, wanted, other) {
	await place.getByText(wanted).first().waitFor();
	await checkOneRow(place, TERMS);
	assert.equal(await place.getByText(other).count(), 0, `also "${other}"`);
}

/** The form in the footer, on the newsletter page and under an issue. */
async function otherPlaces({ open, page, shot, site }, name) {
	await open("/newsletter");
	await cardShot({ page, shot }, `${name}-newsletter`, page.locator(MAIN_FORM));
	await checkOneRow(page.locator(MAIN_FORM), TERMS);
	const footer = footerOf(page);
	await checkEdges(footer, { inset: 0 });
	await cardShot({ page, shot }, `${name}-footer`, footer);
	await open(await issueAddress(site));
	const end = page.locator("section[aria-labelledby='issue-signup']");
	await cardShot({ page, shot }, `${name}-issue`, end);
	await checkOneRow(end, TERMS);
}

const IPAD = { hasTouch: true, viewport: { height: 1180, width: 820 } };

export const scenes = [
	{
		expected: ["newsletter/subscribe answered"],
		name: "visitor",
		play: async (tools) => {
			const { open, page, shot, view } = tools;
			const card = await cardOf(tools);
			await oneNote(card, TERMS, UNVERIFIED);
			await shot("visitor-page");
			await checkEdges(card);
			await cardShot(tools, "visitor-card", card);

			const field = card.getByRole("textbox", { name: "Email" });
			await field.fill(`digest.visitor.${view.name}@example.com`);
			await page.route(SUBSCRIBE, answer(429, { error: "made-up" }));
			await button(card, "Get the digest").click();
			await card.getByRole("alert").waitFor();
			await oneNote(card, "Too many tries from here.", TERMS);
			await checkEdges(card);
			await cardShot(tools, "visitor-error", card);

			await page.unroute(SUBSCRIBE);
			await page.route(SUBSCRIBE, answer(200, { ok: true }));
			await button(card, "Get the digest").click();
			await oneNote(card, "Check your inbox to confirm", TERMS);
			await checkEdges(card);
			await cardShot(tools, "visitor-asked", card);
			await page.unroute(SUBSCRIBE);
			await otherPlaces(tools, "visitor");
			await open("/");
		},
	},
	{
		expected: ["/api/newsletter/me answered 503"],
		name: "member",
		play: async (tools) => {
			const { context, page, shot, site } = tools;
			const { ina } = site["digest-card"];
			forget(ina.email);
			await signInAs(context, ina);
			await page.route(settings, answer(503, { reason: "unavailable" }));
			let card = await cardOf(tools);
			await oneNote(card, TERMS, UNVERIFIED);
			await checkEdges(card);
			await cardShot(tools, "member-card", card);
			await button(card, "Get the digest").click();
			await oneNote(card, "We could not read your digest settings", TERMS);
			await checkEdges(card);
			await cardShot(tools, "member-error", card);

			await page.unroute(settings);
			await button(card, "Try again").click();
			await oneNote(card, "You're in.", TERMS);
			await checkEdges(card);
			await cardShot(tools, "member-joined", card);

			card = await cardOf(tools);
			await button(card, "Unsubscribe").waitFor();
			await shot("subscribed-page");
			await checkEdges(card);
			await cardShot(tools, "subscribed-card", card);
			await otherPlaces(tools, "subscribed");

			card = await cardOf(tools);
			await page.route(settings, answer(503, { reason: "unavailable" }));
			await button(card, "Unsubscribe").click();
			await card.getByRole("alert").waitFor();
			await checkEdges(card);
			await cardShot(tools, "subscribed-error", card);
			await page.unroute(settings);
			await button(card, "Unsubscribe").click();
			await oneNote(card, "You're unsubscribed.", TERMS);
			await checkEdges(card);
			await cardShot(tools, "member-left", card);
			await otherPlaces(tools, "member");

			// Mail to the address came back: nothing is sent to it.
			mongo(
				`db.newslettersubscribers.updateOne({ email: "${ina.email}" }, { $set: { status: "bounced" } })`
			);
			card = await cardOf(tools);
			await card.getByRole("link", { name: "Email settings" }).waitFor();
			await checkEdges(card);
			await cardShot(tools, "member-bounced", card);
		},
	},
	{
		expected: ["send-verification-email answered 500"],
		name: "unverified",
		play: async (tools) => {
			const { context, page, shot, site, view } = tools;
			const { udo } = site["digest-card"];
			forget(udo.email);
			await signInAs(context, udo);
			let card = await cardOf(tools);
			await oneNote(card, UNVERIFIED, TERMS);
			await shot("unverified-page");
			await checkEdges(card);
			await cardShot(tools, "unverified-card", card);

			// Another address does not need the account's: the terms are back.
			const field = card.getByRole("textbox", { name: "Email" });
			await field.fill(`digest.other.${view.name}@example.com`);
			await oneNote(card, TERMS, UNVERIFIED);
			await field.fill(udo.email);
			await oneNote(card, UNVERIFIED, TERMS);

			await page.route(VERIFY_MAIL, answer(500, { message: "made-up" }));
			await button(card, RESEND).click();
			await button(card, "Try again").waitFor();
			await checkEdges(card);
			await cardShot(tools, "unverified-mail-error", card);
			await page.unroute(VERIFY_MAIL);
			await page.route(VERIFY_MAIL, answer(200, { status: true }));
			await button(card, "Try again").click();
			await card.getByText(`Sent to ${udo.email}`).waitFor();
			await checkEdges(card);
			await cardShot(tools, "unverified-mail-sent", card);
			await page.unroute(VERIFY_MAIL);
			await otherPlaces(tools, "unverified");

			card = await cardOf(tools);
			await button(card, "Get the digest").click();
			await oneNote(card, "Check your inbox to confirm", UNVERIFIED);
			await checkEdges(card);
			await cardShot(tools, "unverified-asked", card);
			// Nobody proved that the address is this account's, so after a reload
			// the server tells nothing of it and the field is back.
			card = await cardOf(tools);
			await oneNote(card, UNVERIFIED, TERMS);

			// A reader that is the account's own is shown as waiting.
			mongo(
				`db.newslettersubscribers.updateOne({ email: "${udo.email}" }, { $set: { userId: db.user.findOne({ email: "${udo.email}" })._id } })`
			);
			card = await cardOf(tools);
			await button(card, RESEND).waitFor();
			await oneNote(card, "Check your inbox to confirm", TERMS);
			await checkEdges(card);
			await cardShot(tools, "unverified-waits", card);
			await otherPlaces(tools, "waits");
			forget(udo.email);
		},
	},
	{
		context: IPAD,
		name: "ipad",
		play: async (tools) => {
			const { context, site, view } = tools;
			if (view.width < 500) {
				return;
			}
			const { ina, udo } = site["digest-card"];
			await otherPlaces(tools, "ipad-visitor");
			forget(ina.email, udo.email);
			await signInAs(context, udo);
			await otherPlaces(tools, "ipad-unverified");
			await signInAs(context, ina);
			await otherPlaces(tools, "ipad-member");
			await ina.call("PUT", "/newsletter/me", { daily: false, weekly: true });
			await otherPlaces(tools, "ipad-subscribed");
		},
	},
];
