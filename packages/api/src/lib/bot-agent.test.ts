import { describe, expect, it } from "bun:test";
import { isBotAgent } from "./bot-agent.ts";

describe("isBotAgent", () => {
	it("knows browsers from bots", () => {
		for (const browser of [
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
			"Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
			"Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0",
		]) {
			expect(isBotAgent(browser)).toBe(false);
		}
		for (const bot of [
			"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
			"Mozilla/5.0 (compatible; bingbot/2.0)",
			"Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/143.0.0.0",
			"curl/8.7.1",
			"python-requests/2.32",
		]) {
			expect(isBotAgent(bot)).toBe(true);
		}
	});

	it("takes a request without a user agent for a bot", () => {
		expect(isBotAgent("")).toBe(true);
		expect(isBotAgent(" ")).toBe(true);
		expect(isBotAgent(null)).toBe(true);
		expect(isBotAgent(undefined)).toBe(true);
	});
});
