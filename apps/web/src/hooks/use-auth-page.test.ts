import { describe, expect, it } from "bun:test";
import { authPageHref } from "./use-auth-page";

describe("authPageHref", () => {
	it("keeps the page the visitor wanted on every sign-in page", () => {
		for (const page of ["/login", "/signup", "/forgot-password"] as const) {
			expect(authPageHref(page, "/library?folder=a&sort=new")).toBe(
				`${page}?redirect=%2Flibrary%3Ffolder%3Da%26sort%3Dnew`
			);
		}
	});

	it("is the plain page without one", () => {
		expect(authPageHref("/forgot-password")).toBe("/forgot-password");
	});
});
