import { describe, expect, it } from "bun:test";
import {
	ONBOARD_CARD_COOKIE,
	ONBOARD_CARD_MAX_AGE,
	onboardCardClosed,
	onboardCardCookie,
} from "./agent-onboarding-card";

describe("the close of the Onboard your agent card", () => {
	it("is read from a cookie string, wherever the cookie stands", () => {
		expect(onboardCardClosed(`${ONBOARD_CARD_COOKIE}=1`)).toBe(true);
		expect(
			onboardCardClosed(`theme=dark; ${ONBOARD_CARD_COOKIE}=1; other=2`)
		).toBe(true);
	});

	it("is not read from other cookies, or from a name that only ends the same", () => {
		expect(onboardCardClosed("")).toBe(false);
		expect(onboardCardClosed("un_welcome_closed=1; theme=dark")).toBe(false);
		expect(onboardCardClosed(`not_${ONBOARD_CARD_COOKIE}=1`)).toBe(false);
	});

	it("is written for a year on the whole site, and only over https when asked", () => {
		const plain = onboardCardCookie(false);
		expect(onboardCardClosed(plain)).toBe(true);
		expect(plain).toContain(`Max-Age=${ONBOARD_CARD_MAX_AGE}`);
		expect(plain).toContain("Path=/");
		expect(plain).toContain("SameSite=Lax");
		expect(plain).not.toContain("Secure");
		expect(onboardCardCookie(true)).toContain("; Secure");
	});
});
