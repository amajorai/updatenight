import { describe, expect, test } from "bun:test";
import { authRedirectError } from "./auth-errors";
import {
	VERIFICATION_WORDS,
	verificationFailureText,
} from "./verification-link";

describe("a verification email that was not sent", () => {
	test("too many tries names the wait", () => {
		expect(
			verificationFailureText({ message: "Too many requests.", status: 429 })
		).toBe(VERIFICATION_WORDS.limited);
	});

	test("an address verified elsewhere says so", () => {
		expect(
			verificationFailureText({ code: "EMAIL_ALREADY_VERIFIED", status: 400 })
		).toBe(VERIFICATION_WORDS.verified);
	});

	test("anything without words of its own gets the plain line", () => {
		expect(verificationFailureText({ status: 500 })).toBe(
			VERIFICATION_WORDS.failed
		);
	});
});

describe("a verification link that did not work", () => {
	test("an expired link and a link of another account have their own words", () => {
		expect(authRedirectError("TOKEN_EXPIRED")).toContain("expired");
		expect(authRedirectError("INVALID_USER")).toContain("another account");
	});
});
