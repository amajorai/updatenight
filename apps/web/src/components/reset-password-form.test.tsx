import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { passwordPageUrl } from "@/src/lib/password-link";
import { ExpiredPasswordLink } from "./reset-password-form";

const ORIGIN = "https://site.example.test";
const WANTED = "/device?user_code=ABCD1234";

describe("the page a person wanted, through a new password", () => {
	test("the emailed link carries it, also after the server adds the token", () => {
		const url = new URL(passwordPageUrl(ORIGIN, WANTED));
		url.searchParams.set("token", "a-token");
		const opened = new URL(url.href);

		expect(opened.origin).toBe(ORIGIN);
		expect(opened.pathname).toBe("/reset-password");
		expect(opened.searchParams.get("redirect")).toBe(WANTED);
		expect(opened.searchParams.get("token")).toBe("a-token");
	});

	test("without one the link is the plain page", () => {
		expect(passwordPageUrl(ORIGIN)).toBe(`${ORIGIN}/reset-password`);
	});

	test("an expired link offers a new one that carries it too", () => {
		expect(
			renderToStaticMarkup(<ExpiredPasswordLink redirect={WANTED} />)
		).toContain(
			'href="/forgot-password?redirect=%2Fdevice%3Fuser_code%3DABCD1234"'
		);
		expect(renderToStaticMarkup(<ExpiredPasswordLink />)).toContain(
			'href="/forgot-password"'
		);
	});
});
