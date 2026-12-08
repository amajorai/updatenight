import { describe, expect, it } from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "./newsletter.ts";

describe("the public newsletter switch", () => {
	it("is named once", () => {
		expect(NEWSLETTER_PUBLIC_ENV).toBe("NEWSLETTER_PUBLIC_ENABLED");
	});

	it("is off unless the value is exactly true", () => {
		for (const value of [
			undefined,
			"",
			"1",
			"yes",
			"TRUE",
			"True",
			" true",
			"true ",
			"on",
			"false",
		]) {
			expect(
				newsletterPublicEnabled({ NEWSLETTER_PUBLIC_ENABLED: value })
			).toBe(false);
		}
		expect(newsletterPublicEnabled({})).toBe(false);
	});

	it("is on for true", () => {
		expect(newsletterPublicEnabled({ NEWSLETTER_PUBLIC_ENABLED: "true" })).toBe(
			true
		);
	});
});
