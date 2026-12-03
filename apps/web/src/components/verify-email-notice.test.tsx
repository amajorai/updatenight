import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { VerifyEmailPanel } from "./verify-email-notice";

describe("verify email notice", () => {
	test("explains the refused link and offers the verification email", () => {
		const html = renderToStaticMarkup(
			<VerifyEmailPanel send={() => Promise.resolve(undefined)} />
		);
		expect(html).toContain('role="alert"');
		expect(html).toContain("its address is not");
		expect(html).toContain("Send verification email");
		expect(html).toContain('type="email"');
	});
});
