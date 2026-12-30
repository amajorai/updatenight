import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { InvitationProblem } from "@/src/lib/invitation-problem";
import { InvitationProblemNotice } from "./invitation-problem-notice";

const EMAIL = "member@example.com";
const RESEND = "Resend verification email";
const SWITCH = "Use another account";

function notice(problem: InvitationProblem): string {
	return renderToStaticMarkup(
		<InvitationProblemNotice
			email={EMAIL}
			path="/accept-invitation/one"
			problem={problem}
		/>
	);
}

describe("an invitation that cannot be accepted yet", () => {
	test("an unconfirmed address can ask for the email right there", () => {
		const html = notice("unverified");
		expect(html).toContain(RESEND);
		expect(html).toContain(
			"removes the password and the two-step sign-in set before"
		);
		expect(html).not.toContain(SWITCH);
	});

	test("the wrong account is named and can be left", () => {
		const html = notice("other-account");
		expect(html).toContain(EMAIL);
		expect(html).toContain(SWITCH);
		expect(html).not.toContain(RESEND);
	});

	test("an invitation that is gone or a full team offers neither", () => {
		for (const problem of ["gone", "full", "unavailable"] as const) {
			const html = notice(problem);
			expect(html).toContain("Open your account");
			expect(html).not.toContain(RESEND);
			expect(html).not.toContain(SWITCH);
		}
	});
});
