import { describe, expect, test } from "bun:test";
import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { saveFailureText, saveNote } from "./cadence-messages";

function row(status: SubscriberStatus): SubscriberPreferences {
	return {
		email: "r***@example.com",
		status,
		weekly: true,
		daily: false,
		dailyAvailable: false,
	};
}

const NO_ROW = { addressVerified: null, before: null };
const RAW_OR_SAVED = /\d{3}|Saved|request|error/i;

describe("saveNote, a save answered with the reader's row", () => {
	test("a plain save says saved", () => {
		expect(
			saveNote(
				{ confirmationSent: false, preferences: row("active") },
				{ addressVerified: true, before: row("active") }
			)
		).toEqual({ kept: true, text: "Saved." });
	});

	test("a first save of a verified member says saved", () => {
		expect(
			saveNote(
				{ confirmationSent: false, preferences: row("active") },
				{ addressVerified: true, before: null }
			)
		).toEqual({ kept: true, text: "Saved." });
	});

	test("turning a digest on after an unsubscribe says subscribed again", () => {
		expect(
			saveNote(
				{ confirmationSent: false, preferences: row("active") },
				{ addressVerified: null, before: row("unsubscribed") }
			)
		).toEqual({ kept: true, text: "Saved. You are subscribed again." });
	});

	test("a confirmation email that really went out is named", () => {
		expect(
			saveNote(
				{ confirmationSent: true, preferences: row("pending") },
				{ addressVerified: false, before: row("unsubscribed") }
			)
		).toEqual({
			kept: true,
			text: "We sent you a confirmation email. Open it to start getting the digest.",
		});
	});
});

describe("saveNote, an account whose address is not verified", () => {
	const asked = { confirmationSent: true, preferences: null };
	const unchanged = { confirmationSent: false, preferences: null };

	test("the weekly turned on does not promise an email", () => {
		const note = saveNote(asked, { addressVerified: false, before: null });
		expect(note).toEqual({
			kept: true,
			text: "If this address is not on the list yet, we sent it a confirmation email. Verify your account's email address to manage the digest here.",
		});
		expect(note.text).not.toContain("We sent you");
	});

	test("the same answer reads the same whatever the session says", () => {
		// Only the path of an unverified address answers this way, and the
		// session's copy of the flag may be old or still loading.
		const text = saveNote(asked, { addressVerified: false, before: null }).text;
		expect(saveNote(asked, { addressVerified: null, before: null }).text).toBe(
			text
		);
		expect(saveNote(asked, { addressVerified: true, before: null }).text).toBe(
			text
		);
	});

	test("anything else changed nothing and never says saved", () => {
		const note = saveNote(unchanged, { addressVerified: false, before: null });
		expect(note).toEqual({
			kept: false,
			text: "Verify your account's email address first. Nothing was changed.",
		});
		expect(note.text).not.toContain("Saved");
	});
});

describe("saveNote, nothing changed for another reason", () => {
	const unchanged = { confirmationSent: false, preferences: null };

	test("a verified member is not told to verify", () => {
		// The address is on a row of another account.
		const note = saveNote(unchanged, { addressVerified: true, before: null });
		expect(note).toEqual({
			kept: false,
			text: "Nothing was changed. To manage the digest for this address, use the email settings link at the bottom of a digest email.",
		});
		expect(note.text).not.toContain("Verify");
	});

	test("an unknown session gets the line that is true either way", () => {
		expect(saveNote(unchanged, NO_ROW)).toEqual({
			kept: false,
			text: "Nothing was changed. If your account's email address is not verified yet, verify it first.",
		});
	});
});

describe("saveFailureText", () => {
	test("each refusal has its own line", () => {
		expect(saveFailureText("plan")).toBe(
			"The daily digest comes with a paid plan."
		);
		expect(saveFailureText("signed-out")).toBe(
			"You are signed out. Sign in again to save."
		);
		expect(saveFailureText("rate-limited")).toBe(
			"Too many changes in a short time. Try again in about an hour."
		);
		expect(saveFailureText("unavailable")).toBe(
			"Email settings are not available right now. Try again in a few minutes."
		);
	});

	test("too many saves get a plain line with no status number, and never read as saved", () => {
		const text = saveFailureText("rate-limited");
		expect(text).not.toMatch(RAW_OR_SAVED);
		expect(text).toContain("Try again");
	});

	test("everything else asks for another try", () => {
		for (const reason of ["error", "invalid", "not-found"] as const) {
			expect(saveFailureText(reason)).toBe(
				"That did not work. Please try again."
			);
		}
	});
});
