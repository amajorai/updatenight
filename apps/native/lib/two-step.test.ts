import { describe, expect, it } from "bun:test";
import { needsSecondStep } from "./two-step";

describe("needsSecondStep", () => {
	it("is true only when the server asks for the second step", () => {
		expect(needsSecondStep({ twoFactorRedirect: true })).toBe(true);
		expect(needsSecondStep({ token: "t", user: { id: "u" } })).toBe(false);
		expect(needsSecondStep(null)).toBe(false);
	});
});
