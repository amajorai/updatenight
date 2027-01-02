import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type ConfirmEmailStep, ConfirmEmailView } from "./confirm-email-view";

const EMAIL = "ada@example.com";
const HEADING_RE = /<h1[\s>]/g;
const EVERY_STEP: readonly ConfirmEmailStep[] = [
	"no-link",
	"loading",
	"signed-out",
	"ready",
	"confirming",
	"kept",
	"cleared",
	"before",
	"expired",
	"broken",
	"failed",
];

function page(step: ConfirmEmailStep, next = "/account", signedInAs?: string) {
	return renderToStaticMarkup(
		<ConfirmEmailView
			email={EMAIL}
			next={next}
			onConfirm={() => undefined}
			signedInAs={signedInAs}
			step={step}
		/>
	);
}

describe("the page of the confirmation mail", () => {
	test("has one heading in every step", () => {
		for (const step of EVERY_STEP) {
			expect(page(step).match(HEADING_RE)).toHaveLength(1);
		}
	});

	test("says to a signed-in member that the password stays", () => {
		const markup = page("ready");
		expect(markup).toContain(EMAIL);
		expect(markup).toContain("Your password stays as it is.");
		expect(markup).toContain("Confirm my email");
	});

	test("offers to sign in first, and says what goes without it", () => {
		const markup = page("signed-out");
		expect(markup.indexOf("Sign in first")).toBeLessThan(
			markup.indexOf("Confirm without signing in")
		);
		expect(markup).toContain("This removes the password");
		expect(markup).not.toContain("You are signed in here");
		expect(page("signed-out", "/account", "bo@example.com")).toContain(
			"You are signed in here as bo@example.com."
		);
	});

	test("goes on to the page that asked for the mail", () => {
		for (const step of ["kept", "cleared"] as const) {
			expect(page(step, "/accept-invitation/one")).toContain(
				'href="/accept-invitation/one"'
			);
		}
		expect(page("cleared", "/accept-invitation/one")).toContain(
			"Set a new password"
		);
	});

	test("offers a new mail for an old link, and another try after trouble", () => {
		expect(page("expired")).toContain("Resend verification email");
		expect(page("failed")).toContain("Try again");
	});
});
