import { describe, expect, it } from "bun:test";
import { isSafeHref } from "./safe-href";

describe("isSafeHref", () => {
	it("keeps https, mail and paths on this site", () => {
		for (const href of [
			"https://bun.sh",
			"mailto:hi@example.com",
			"/tools/bun",
			"#usage",
		]) {
			expect(isSafeHref(href)).toBe(true);
		}
	});

	it("drops scripts, data, plain http and other hosts without a scheme", () => {
		for (const href of [
			"javascript:alert(1)",
			" JavaScript:alert(1)",
			"data:text/html,hi",
			"http://example.com",
			"//attacker.example/x",
			"vbscript:x",
		]) {
			expect(isSafeHref(href)).toBe(false);
		}
	});
});
