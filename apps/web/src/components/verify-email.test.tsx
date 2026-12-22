import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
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
});
