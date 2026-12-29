import { describe, expect, it } from "bun:test";
import { isPublicPage } from "./page-card";
import { activeDismissals, DEFAULT_SETTINGS, DISMISS_DAYS, mergeSettings } from "./settings";

const DAY = 24 * 60 * 60 * 1000;

describe("extension settings", () => {
	it("shows the card and the new tab page, and hides link marks by default", () => {
		expect(DEFAULT_SETTINGS).toEqual({ pageCard: true, linkHints: false, newTab: true });
		expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
		expect(mergeSettings("junk")).toEqual(DEFAULT_SETTINGS);
	});

	it("keeps stored choices and ignores values of the wrong type", () => {
		const chosen = { pageCard: false, linkHints: true, newTab: false };
		expect(mergeSettings(chosen)).toEqual(chosen);
		expect(mergeSettings({ pageCard: "no", linkHints: 1, newTab: null })).toEqual(DEFAULT_SETTINGS);
	});

	it("forgets a closed card after the dismiss period", () => {
		const now = 1_000 * DAY;
		const stored = {
			recent: now - DAY,
			old: now - (DISMISS_DAYS + 1) * DAY,
			broken: "yesterday",
		};
		expect(activeDismissals(stored, now)).toEqual({ recent: now - DAY });
		expect(activeDismissals(null, now)).toEqual({});
	});
});

describe("pages the card asks about", () => {
	it("checks public web pages", () => {
		expect(isPublicPage("https://camoubrowser.com/")).toBe(true);
		expect(isPublicPage("http://example.org/docs?x=1")).toBe(true);
	});

	it("never sends local, private or non-web addresses", () => {
		for (const url of [
			"chrome://extensions",
			"file:///C:/notes.html",
			"about:blank",
			"http://localhost:3000",
			"http://intranet/home",
			"https://nas.local/",
			"https://printer.lan/",
			"https://router.home.arpa/",
			"http://10.0.0.5/",
			"http://192.168.1.1/",
			"http://172.20.1.1/",
			"http://127.0.0.1:8080/",
			"http://169.254.1.1/",
			"http://[::1]/",
			"https://user:secret@example.com/",
			"not a url",
		]) {
			expect(isPublicPage(url)).toBe(false);
		}
	});
});
