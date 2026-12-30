import { describe, expect, it } from "bun:test";
import { accountProfileChange, accountProfileProblem } from "./account-profile";
import { ApiError } from "./api-error";

const refused = (status: number, body?: unknown) =>
	accountProfileProblem(new ApiError(status, "/api/auth/update-user", body));

describe("what the profile form sends", () => {
	it("leaves an empty username out for an account without one", () => {
		expect(
			accountProfileChange({ name: " Ada Lovelace ", username: "" }, {})
		).toEqual({ change: { name: "Ada Lovelace" } });
	});

	it("sends the username that was filled in", () => {
		expect(
			accountProfileChange(
				{ name: "Ada", username: "ada_l" },
				{ username: "ada" }
			)
		).toEqual({ change: { name: "Ada", username: "ada_l" } });
	});

	it("does not send a name of nothing, or a username that was cleared", () => {
		expect(accountProfileChange({ name: "  ", username: "ada" }, {})).toEqual({
			problem: "Enter your name.",
		});
		expect(
			accountProfileChange({ name: "Ada", username: "" }, { username: "ada" })
		).toEqual({ problem: "A username needs at least 3 characters." });
	});
});

describe("what the profile form says when saving failed", () => {
	it("names what is wrong with the username", () => {
		expect(refused(400, { code: "USERNAME_IS_ALREADY_TAKEN" })).toBe(
			"That username is taken. Choose another."
		);
		expect(refused(400, { code: "INVALID_USERNAME" })).toBe(
			"A username can only have letters, numbers, dots and underscores."
		);
	});

	it("never shows the address of the request", () => {
		expect(refused(500)).toBe("Please try again.");
		expect(refused(400, { code: "SOMETHING_NEW" })).toBe("Please try again.");
		expect(accountProfileProblem(new Error("fetch failed"))).toBe(
			"Please try again."
		);
	});
});
