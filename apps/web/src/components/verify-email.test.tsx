import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buttonWords,
	VERIFY_EFFECT,
	VerifyEmailLine,
	VerifyEmailPanel,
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
});
