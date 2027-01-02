import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buttonWords,
	VERIFY_EFFECT,
	VerifyEmailLine,
	VerifyEmailPanel,
	verifyLineWords,
} from "./verify-email";

const EMAIL = "member@example.com";

describe("resend verification email", () => {
	test("the account panel names the address and what the link does", () => {
		const markup = renderToStaticMarkup(<VerifyEmailPanel email={EMAIL} />);
		expect(markup).toContain(EMAIL);
		expect(markup).toContain(VERIFY_EFFECT);
		expect(markup).toContain("Resend verification email");
	});

	test("the signup line has the same button and claims nothing was sent", () => {
		const markup = renderToStaticMarkup(<VerifyEmailLine email={EMAIL} />);
		expect(markup).toContain("Resend verification email");
		expect(markup).not.toContain("Sent to");
	});

	test("after a failure the button offers another try", () => {
		expect(buttonWords("failed")).toBe("Try again");
		expect(buttonWords("sent")).toBe("Send again");
	});

	test("the signup line stays one line: the outcome takes its words' place", () => {
		expect(verifyLineWords(EMAIL, { step: "idle" })).toBe(
			"Your email isn't verified."
		);
		expect(verifyLineWords(EMAIL, { step: "sending" })).toBe(
			"Your email isn't verified."
		);
		expect(verifyLineWords(EMAIL, { step: "sent" })).toBe(
			`Sent to ${EMAIL}. The link works for one hour.`
		);
		expect(
			verifyLineWords(EMAIL, { step: "failed", words: "Too many tries." })
		).toBe("Too many tries.");
	});
});
