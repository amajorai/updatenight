import { describe, expect, test } from "bun:test";
import { ownSitePath } from "./own-site-path";

describe("ownSitePath", () => {
	test("a link to our site becomes a path on this app", () => {
		expect(ownSitePath("https://updatenight.com/tools/tear")).toBe(
			"/tools/tear"
		);
		expect(ownSitePath("https://updatenight.com")).toBe("/");
		expect(ownSitePath("https://www.updatenight.com/news?tab=top#a")).toBe(
			"/news?tab=top#a"
		);
		expect(ownSitePath("https://app.updatenight.com/docs/cli")).toBe(
			"/docs/cli"
		);
		expect(ownSitePath("http://UPDATENIGHT.com/pricing")).toBe("/pricing");
	});

	test("the old docs host lands on the docs", () => {
		expect(
			ownSitePath("https://docs.updatenight.com/docs/cli/installation")
		).toBe("/docs/cli/installation");
		expect(ownSitePath("https://docs.updatenight.com/")).toBe("/docs");
		expect(ownSitePath("https://docs.updatenight.com/anything")).toBe("/docs");
	});

	test("this deployment's own host counts as ours", () => {
		expect(
			ownSitePath("https://un.example.org/tools/x", "un.example.org")
		).toBe("/tools/x");
		expect(ownSitePath("https://un.example.org/tools/x")).toBeNull();
	});

	test("other sites, the API and odd addresses stay as they are", () => {
		expect(
			ownSitePath("https://github.com/updatenighthq/updatenight")
		).toBeNull();
		expect(ownSitePath("https://api.updatenight.com/version")).toBeNull();
		expect(ownSitePath("https://updatenight.com.evil.dev/x")).toBeNull();
		expect(ownSitePath("https://evilupdatenight.com/x")).toBeNull();
		expect(ownSitePath("https://updatenight.com:8443/x")).toBeNull();
		expect(ownSitePath("mailto:hi@updatenight.com")).toBeNull();
		expect(ownSitePath("/tools/x")).toBeNull();
		expect(ownSitePath("not a url")).toBeNull();
	});
});
