import { describe, expect, test } from "bun:test";
import type { SubscriberStatus } from "@updatenight/types/newsletter";
import { type LeaveCopy, leaveCopy, WAY_BACK_AFTER_NO } from "./leave-messages";
import type { LeaveStep } from "./leave-state";

const EMAIL = "r***@example.com";
const EVERY_STEP: readonly LeaveStep[] = [
	"ask",
	"ask-unconfirmed",
	"left",
	"refused",
	"left-before",
	"stopped",
	"not-on-list",
];
const EM_DASH = /\u2014/;
const FORM_SENDS_AGAIN =
	/subscribe again on the newsletter page|we will send (you )?a new/i;

function copy(
	step: LeaveStep,
	status: SubscriberStatus | null = null
): LeaveCopy {
	return leaveCopy({ email: EMAIL, status, step });
}

function wayBack(step: LeaveStep): string {
	const back = copy(step).back;
	return back ? `${back.before} ${back.link} ${back.after}` : "";
}

describe("leaveCopy", () => {
	test("only the two steps before the button have one", () => {
		expect(copy("ask").button).toEqual({
			idle: "Unsubscribe",
			working: "Unsubscribing",
		});
		expect(copy("ask-unconfirmed").button?.idle).toBe(
			"Never send to this address"
		);
		for (const step of EVERY_STEP.slice(2)) {
			expect(copy(step).button).toBeNull();
		}
	});

	test("an unsubscribed reader is told of the settings link, and that the form stays closed", () => {
		expect(copy("left").title).toBe("You are unsubscribed");
		expect(copy("left").text).toContain(EMAIL);
		expect(copy("left").back?.to).toBe("settings");
		expect(wayBack("left")).toBe(
			"Changed your mind, or want fewer emails instead? Open your email settings to come back or pick the weekly or daily digest. The link that brought you here keeps working, so you can also do this later from the email. The signup form will not bring this address back, because anybody can fill it in. An Update Night account that has this address verified can turn the digest on too."
		);
		expect(wayBack("left")).not.toMatch(FORM_SENDS_AGAIN);
	});

	test("after a no the page names the ways back that work, and not the signup form", () => {
		expect(copy("refused").title).toBe("We will not write to this address");
		expect(copy("refused").text).toBe(
			`Update Night will send nothing more to ${EMAIL}, also when somebody enters it in the signup form again. This took effect at once.`
		);
		expect(copy("refused").back?.to).toBe("settings");
		const back = wayBack("refused");
		expect(back).toContain("The signup form will not bring this address back");
		expect(back).toContain("Open your email settings");
		expect(back).toContain(
			"The link that brought you here keeps working, so you can also do this later from the email."
		);
		expect(back).toContain("account that has this address verified");
		expect(back).not.toMatch(FORM_SENDS_AGAIN);
	});

	test("the confirm page's line after a no is made of the same sentences", () => {
		// Two sentences of the page after a no, and the name of the button
		// the reader pressed. One text each, so they cannot drift apart.
		const before = copy("refused").back?.before ?? "";
		const after = copy("refused").back?.after ?? "";
		const formStaysClosed = before.slice(before.indexOf("The signup form"));
		const accountWayBack = after.slice(after.indexOf("An Update Night"));
		expect(formStaysClosed).toBe(
			"The signup form will not bring this address back, because anybody can fill it in."
		);
		expect(accountWayBack).toBe(
			"An Update Night account that has this address verified can turn the digest on too."
		);
		expect(WAY_BACK_AFTER_NO).toContain(formStaysClosed);
		expect(WAY_BACK_AFTER_NO).toContain(accountWayBack);
		expect(WAY_BACK_AFTER_NO).toContain(
			`"${copy("ask-unconfirmed").button?.idle}"`
		);
		expect(WAY_BACK_AFTER_NO).toContain("a link to your email settings");
		expect(WAY_BACK_AFTER_NO).not.toMatch(FORM_SENDS_AGAIN);
		expect(WAY_BACK_AFTER_NO).not.toMatch(EM_DASH);
	});

	test("a link that was unsubscribed before promises nothing of the signup form", () => {
		// The form sends nothing to an address that left, however it left,
		// so the words hold for a reader who confirmed and one who said no.
		const back = wayBack("left-before");
		expect(copy("left-before").back?.to).toBe("settings");
		expect(back).toContain("open your email settings");
		expect(back).toContain("The signup form will not bring this address back");
		expect(back).toContain("account that has this address verified");
		expect(back).not.toMatch(FORM_SENDS_AGAIN);
	});

	test("an address we stopped sending to gets the reason and no way back", () => {
		expect(copy("stopped", "bounced").text).toBe(
			`Mail to this address could not be delivered, so we stopped sending to it. Nothing more goes to ${EMAIL}.`
		);
		expect(copy("stopped", "complained").text).toBe(
			`A digest to this address was marked as spam, so we stopped sending to it. Nothing more goes to ${EMAIL}.`
		);
		expect(copy("stopped", "bounced").back).toBeNull();
	});

	test("a link with nothing stored points to the signup page, not to settings", () => {
		const gone = leaveCopy({ email: "", status: null, step: "not-on-list" });
		expect(gone.back?.to).toBe("signup");
		expect(gone.text).not.toContain("***");
	});

	test("every step has a title and a text in plain marks", () => {
		for (const step of EVERY_STEP) {
			const { back, text, title } = copy(step, "bounced");
			expect(title.length).toBeGreaterThan(0);
			expect(text.length).toBeGreaterThan(0);
			for (const part of [title, text, back?.before, back?.after]) {
				expect(part ?? "").not.toMatch(EM_DASH);
			}
		}
	});
});
