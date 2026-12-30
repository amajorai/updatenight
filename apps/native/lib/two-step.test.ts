import { describe, expect, it } from "bun:test";
import {
	isWholeCode,
	needsSecondStep,
	secondStepWords,
	typedCode,
} from "./two-step";

describe("needsSecondStep", () => {
	it("is true only when the server asks for the second step", () => {
		expect(needsSecondStep({ twoFactorRedirect: true })).toBe(true);
		expect(needsSecondStep({ token: "t", user: { id: "u" } })).toBe(false);
		expect(needsSecondStep(null)).toBe(false);
	});
});

describe("the typed code", () => {
	it("keeps the six digits of an app code, however it was pasted", () => {
		expect(typedCode("app", " 123 456 ")).toBe("123456");
		expect(typedCode("app", "1234567")).toBe("123456");
	});

	it("keeps a recovery code as it was saved", () => {
		expect(typedCode("recovery", " aB3dE-fG7hI \n")).toBe("aB3dE-fG7hI");
	});

	it("is sent only when it is whole", () => {
		expect(isWholeCode("app", "12345")).toBe(false);
		expect(isWholeCode("app", "123456")).toBe(true);
		expect(isWholeCode("recovery", "abc")).toBe(false);
		expect(isWholeCode("recovery", "aB3dE-fG7hI")).toBe(true);
	});
});

describe("secondStepWords", () => {
	it("says what to do next in plain words", () => {
		expect(secondStepWords({ code: "INVALID_CODE", status: 401 })).toBe(
			"That code is not right. Check the app and try again.",
		);
		expect(
			secondStepWords({ code: "INVALID_TWO_FACTOR_COOKIE", status: 401 }),
		).toBe("That took too long. Start again.");
	});

	it("tells a locked account from too many requests", () => {
		expect(
			secondStepWords({ code: "ACCOUNT_TEMPORARILY_LOCKED", status: 429 }),
		).toContain("15 minutes");
		expect(secondStepWords({ status: 429 })).toContain("wait a minute");
	});
});
