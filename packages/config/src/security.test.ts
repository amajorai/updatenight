import { expect, test } from "bun:test";
import {
	configuredExtensionOrigins,
	safeRedirect,
	trustedMutation,
} from "./security";

test("redirects stay on the application origin", () => {
	for (const target of [
		"//attacker.test",
		"/\\attacker.test",
		"/\n/attacker.test",
		"https://attacker.test",
	]) {
		expect(safeRedirect(target)).toBe("/dashboard");
	}
	expect(safeRedirect("/library?tab=saved")).toBe("/library?tab=saved");
});
test("cookie writes require trusted origin without accepting arbitrary bearer headers", () => {
	const headers = new Headers({
		cookie: "session=x",
		authorization: "Bearer invalid",
	});
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(false);
	headers.set("origin", "https://attacker.test");
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(false);
	headers.set("origin", "https://web.example.test");
	expect(
		trustedMutation(headers, "https://api.example.test/action", [
			"https://web.example.test",
		])
	).toBe(true);
	expect(
		trustedMutation(
			new Headers({ authorization: "Bearer legitimate" }),
			"https://api.example.test/action",
			[]
		)
	).toBe(true);
});

test("extension trust requires complete explicitly configured browser origins", () => {
	const chrome = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
	const firefox = "moz-extension://12345678-1234-1234-1234-123456789abc";
	expect(configuredExtensionOrigins(undefined)).toEqual([]);
	expect(
		configuredExtensionOrigins(
			` ${chrome},${firefox},chrome-extension://,moz-extension://,${chrome}/evil,https://example.com`
		)
	).toEqual([chrome, firefox]);
	expect(
		configuredExtensionOrigins(
			"chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"
		)
	).toEqual([]);
});
