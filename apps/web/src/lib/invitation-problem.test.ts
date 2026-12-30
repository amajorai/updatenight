import { describe, expect, it } from "bun:test";
import { invitationProblem } from "./invitation-problem";

describe("why an invitation cannot be shown", () => {
	it("tells the wrong account and an unconfirmed address apart", () => {
		expect(
			invitationProblem({
				code: "YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION",
				status: 403,
			})
		).toBe("other-account");
		expect(
			invitationProblem({
				code: "EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION",
				status: 403,
			})
		).toBe("unverified");
	});

	it("reads what accepting it answers", () => {
		expect(
			invitationProblem({
				code: "EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION",
				status: 403,
			})
		).toBe("unverified");
		expect(
			invitationProblem({
				code: "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED",
				status: 403,
			})
		).toBe("full");
	});

	it("calls a used or expired invitation gone, and the rest unavailable", () => {
		expect(invitationProblem({ status: 400 })).toBe("gone");
		expect(invitationProblem({ status: 500 })).toBe("unavailable");
		expect(invitationProblem(null)).toBe("unavailable");
	});
});
