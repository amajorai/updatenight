import { describe, expect, test } from "bun:test";
import {
	DEAD_LINK_AFTER,
	SETTINGS_UNREAD,
	SUBSCRIBE_DONE,
	SUBSCRIBE_RETRY,
	subscribeFailureText,
} from "./subscribe-messages";

const PROMISES = /\b(sent|is on its way|you're in|you are in|subscribed)\b/i;
const TECHNICAL = /\d{3}|JSON|request|media type/i;

describe("the line after a signup", () => {
	test("asks the reader to look and promises no email", () => {
		expect(SUBSCRIBE_DONE).toBe(
			"Check your inbox to confirm. The digest starts once you open the link."
		);
		expect(SUBSCRIBE_DONE).not.toMatch(PROMISES);
	});

	test("the hint reads as one sentence around its button", () => {
		expect(
			`${SUBSCRIBE_RETRY.before} ${SUBSCRIBE_RETRY.action} ${SUBSCRIBE_RETRY.after}`
		).toBe("No mail? Try again in about ten minutes.");
	});
});

describe("the card of a link that no longer works, after the field was used", () => {
	test("asking for a new link promises no email: it reads the same for every address", () => {
		const { text, title } = DEAD_LINK_AFTER.asked;
		expect(title).toBe("You asked for a new link");
		expect(`${title} ${text}`).not.toMatch(PROMISES);
	});

	test("a member who joined with their own address may be told so", () => {
		expect(DEAD_LINK_AFTER.joined.title).toBe("You are subscribed");
	});
});

describe("the line when a member's settings could not be read", () => {
	test("says nothing was asked for, in plain words", () => {
		expect(SETTINGS_UNREAD).toBe(
			"We could not read your digest settings, so nothing has changed."
		);
		expect(SETTINGS_UNREAD).not.toMatch(TECHNICAL);
		expect(SETTINGS_UNREAD).not.toContain("inbox");
	});
});

describe("subscribeFailureText", () => {
	test("a 429 says to come back later in plain words", () => {
		expect(subscribeFailureText("rate-limited")).toBe(
			"Too many tries from here. Try again in about an hour."
		);
	});

	test("a 415 says what the reader can do about it", () => {
		expect(subscribeFailureText("unsupported")).toBe(
			"This page did not send your address in a form we can read. Reload the page and try again."
		);
	});

	test("a bad address and an outage keep their own lines", () => {
		expect(subscribeFailureText("invalid")).toBe(
			"That address does not look right. Check it and try again."
		);
		expect(subscribeFailureText("unavailable")).toBe(
			"Signups are not working right now. Try again in a few minutes."
		);
	});

	test("no failure text shows a status number or a technical word", () => {
		const reasons = [
			"invalid",
			"expired",
			"signed-out",
			"plan",
			"not-found",
			"unsupported",
			"rate-limited",
			"unavailable",
			"error",
		] as const;
		for (const reason of reasons) {
			expect(subscribeFailureText(reason)).not.toMatch(TECHNICAL);
		}
	});
});
