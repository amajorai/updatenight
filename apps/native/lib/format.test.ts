import { describe, expect, it } from "bun:test";
import {
	compactNumber,
	countWords,
	hostOf,
	initialOf,
	kindLabel,
	pricingLabel,
	timeAgo,
	withNames,
} from "./format";

const NOW = Date.parse("2026-12-14T10:00:00.000Z");

describe("timeAgo", () => {
	it("says now, minutes, hours and days like the web feed", () => {
		expect(timeAgo("2026-12-14T09:59:40.000Z", NOW)).toBe("now");
		expect(timeAgo("2026-12-14T09:55:00.000Z", NOW)).toBe("5m ago");
		expect(timeAgo("2026-12-14T07:00:00.000Z", NOW)).toBe("3h ago");
		expect(timeAgo("2026-12-11T10:00:00.000Z", NOW)).toBe("3d ago");
	});

	it("shows a date after a week, with the year only when it differs", () => {
		expect(timeAgo("2026-11-02T10:00:00.000Z", NOW)).toBe("Nov 2");
		expect(timeAgo("2025-11-02T10:00:00.000Z", NOW)).toBe("Nov 2, 2025");
	});

	it("gives nothing for a date it cannot read", () => {
		expect(timeAgo("not a date", NOW)).toBe("");
	});
});

describe("compactNumber", () => {
	it("shortens thousands and millions", () => {
		expect(compactNumber(999)).toBe("999");
		expect(compactNumber(1000)).toBe("1K");
		expect(compactNumber(1234)).toBe("1.2K");
		expect(compactNumber(14_435)).toBe("14K");
		expect(compactNumber(552_000)).toBe("552K");
		expect(compactNumber(2_500_000)).toBe("2.5M");
	});
});

describe("labels", () => {
	it("names pricing in plain words", () => {
		expect(pricingLabel("open-source")).toBe("Open source");
		expect(pricingLabel("freemium")).toBe("Freemium");
		expect(pricingLabel("pay-as-you-go")).toBe("Pay as you go");
		expect(pricingLabel(undefined)).toBeNull();
	});

	it("names entry kinds", () => {
		expect(kindLabel("mcp")).toBe("MCP server");
		expect(kindLabel("skill")).toBe("Skill");
		expect(kindLabel(undefined)).toBe("Tool");
	});

	it("reads hosts and initials", () => {
		expect(hostOf("https://www.example.com/a?b=1")).toBe("example.com");
		expect(hostOf("not a url")).toBe("not a url");
		expect(initialOf(" ada")).toBe("A");
		expect(initialOf("")).toBe("?");
	});

	it("counts replies", () => {
		expect(countWords(0, "reply", "replies", "Replies")).toBe("Replies");
		expect(countWords(1, "reply", "replies", "Replies")).toBe("1 reply");
		expect(countWords(1200, "reply", "replies", "Replies")).toBe(
			"1.2K replies",
		);
	});
});

describe("withNames", () => {
	it("shows a saved mention as the name and leaves other links", () => {
		expect(withNames("Thanks [@Ada \\] L](user://ada) and @bob")).toBe(
			"Thanks @Ada ] L and @bob",
		);
		expect(withNames("[docs](https://example.com)")).toBe(
			"[docs](https://example.com)",
		);
	});
});
