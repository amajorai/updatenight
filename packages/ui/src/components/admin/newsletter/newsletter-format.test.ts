import { describe, expect, it } from "bun:test";
import {
	EMPTY_ISSUE_STATS,
	type IssueStats,
	type IssueSummary,
	type SubscriberGrowthPoint,
} from "@updatenight/types/newsletter";
import {
	asSentence,
	changedWords,
	clickRate,
	formatChange,
	formatDateTime,
	formatDay,
	formatRate,
	growthChange,
	hourLabel,
	importCounts,
	importSummary,
	leftWithin,
	localDayKey,
	openRate,
	pageCount,
	plural,
	readerDay,
	recentRates,
	sendRefusal,
	TEST_MAIL_PUBLIC_OFF,
	topLinks,
	weekdayName,
	zoneName,
} from "./newsletter-format";

const EM_DASH = /\u2014/;

function stats(fields: Partial<IssueStats>): IssueStats {
	return { ...EMPTY_ISSUE_STATS, ...fields };
}

function sentIssue(
	sentAt: string,
	fields: Partial<IssueStats>,
	status: IssueSummary["status"] = "sent"
): IssueSummary & { stats: IssueStats } {
	return {
		id: sentAt,
		kind: "weekly",
		periodKey: sentAt.slice(0, 10),
		preheader: "",
		sentAt,
		slug: `weekly-${sentAt.slice(0, 10)}`,
		status,
		subject: "Issue",
		stats: stats(fields),
	};
}

function point(day: string, active: number, left = 0): SubscriberGrowthPoint {
	return { day, active, joined: 0, left };
}

describe("rates", () => {
	it("counts against delivered, or sent while no delivery report is in", () => {
		expect(openRate(stats({ delivered: 200, sent: 210, opened: 50 }))).toBe(
			0.25
		);
		expect(openRate(stats({ sent: 100, opened: 40 }))).toBe(0.4);
		expect(clickRate(stats({ delivered: 50, clicked: 5 }))).toBe(0.1);
		expect(openRate(stats({}))).toBeNull();
	});

	it("writes a rate as a percent with one decimal", () => {
		expect(formatRate(0.4567)).toBe("45.7%");
		expect(formatRate(1)).toBe("100%");
		expect(formatRate(null)).toBe("–");
	});

	it("pools the last sent issues and skips drafts and stopped ones", () => {
		const issues = [
			sentIssue("2026-11-01T02:00:00.000Z", { delivered: 1000, opened: 0 }),
			sentIssue("2026-11-08T02:00:00.000Z", {
				delivered: 100,
				opened: 50,
				clicked: 10,
			}),
			sentIssue("2026-11-15T02:00:00.000Z", {
				delivered: 300,
				opened: 150,
				clicked: 30,
			}),
			sentIssue(
				"2026-11-22T02:00:00.000Z",
				{ delivered: 100, opened: 25 },
				"halted"
			),
		];
		expect(recentRates(issues, 2)).toEqual({
			issues: 2,
			open: 0.5,
			click: 0.1,
		});
		expect(recentRates([], 4)).toEqual({ issues: 0, open: null, click: null });
	});
});

describe("growth", () => {
	const growth = [
		point("2026-12-01", 100),
		point("2026-12-02", 104, 1),
		point("2026-12-03", 103, 2),
		point("2026-12-04", 110),
	];

	it("compares today with the end of a day some days back", () => {
		expect(growthChange(growth, 1)).toBe(7);
		expect(growthChange(growth, 3)).toBe(10);
		expect(growthChange(growth, 4)).toBeNull();
	});

	it("adds who left in the last days", () => {
		expect(leftWithin(growth, 2)).toBe(2);
		expect(leftWithin(growth, 30)).toBe(3);
	});

	it("signs a change", () => {
		expect(formatChange(1200)).toBe("+1,200");
		expect(formatChange(-3)).toBe("-3");
		expect(formatChange(0)).toBe("0");
	});
});

describe("asSentence", () => {
	it("starts with a capital and ends with a full stop", () => {
		expect(asSentence(" no provider key is set ")).toBe(
			"No provider key is set."
		);
		expect(asSentence("Sending is off.")).toBe("Sending is off.");
	});
});

describe("changedWords", () => {
	const saved = { subject: "Six tools", preheader: "And news", intro: "Hi." };

	it("sends only the fields that changed, trimmed", () => {
		expect(changedWords(saved, { ...saved, subject: " Seven tools " })).toEqual(
			{ subject: "Seven tools" }
		);
		expect(changedWords(saved, { ...saved, preheader: "" })).toEqual({
			preheader: "",
		});
	});

	it("is empty when only spaces changed", () => {
		expect(changedWords(saved, { ...saved, intro: "Hi.  " })).toEqual({});
	});
});

describe("labels", () => {
	it("orders clicked links by clicks and drops unclicked ones", () => {
		const link = (label: string, clicks: number, uniqueClicks: number) => ({
			label,
			clicks,
			uniqueClicks,
			section: "tool" as const,
			url: `https://example.com/${label}`,
		});
		expect(
			topLinks(
				[link("a", 3, 3), link("b", 0, 0), link("c", 9, 4), link("d", 3, 2)],
				2
			).map((item) => item.label)
		).toEqual(["c", "a"]);
	});

	it("names days, hours, zones and counts", () => {
		expect(weekdayName(6)).toBe("Saturday");
		expect(hourLabel(9)).toBe("09:00");
		expect(zoneName("America/New_York")).toBe("New York");
		expect(plural(1, "reader")).toBe("1 reader");
		expect(plural(2500, "reader")).toBe("2,500 readers");
		expect(pageCount(0, 50)).toBe(1);
		expect(pageCount(101, 50)).toBe(3);
	});

	it("writes times in the newsletter's zone and days without one", () => {
		expect(formatDateTime("2026-12-12T02:00:00.000Z", "Asia/Singapore")).toBe(
			"Sat 12 Dec, 10:00"
		);
		expect(formatDay("2026-12-05")).toBe("5 Dec 2026");
		expect(formatDay("2026-12-05", false)).toBe("5 Dec");
		expect(formatDay("soon")).toBe("soon");
		expect(localDayKey("2026-12-04T17:30:00.000Z", "Asia/Singapore")).toBe(
			"2026-12-05"
		);
		expect(localDayKey("2026-12-04T17:30:00.000Z", "UTC")).toBe("2026-12-04");
	});

	it("says what an import did, or what a dry run found", () => {
		const counts = {
			mail: "none" as const,
			total: 10,
			added: 6,
			existing: 2,
			unsubscribed: 1,
			invalid: 1,
			confirmationsQueued: 0,
		};
		expect(importSummary({ ...counts, dryRun: false })).toBe(
			"6 new readers added, 2 already on the list, 1 unsubscribed or bounced, never mailed, 1 row without a usable address. 10 rows read."
		);
		expect(importSummary({ ...counts, dryRun: true })).toBe(
			"Dry run, nothing written: 6 new readers to add, 2 already on the list, 1 unsubscribed or bounced, never mailed, 1 row without a usable address. 10 rows read."
		);
		// With confirmation emails (always, for the old waitlist) nobody is a
		// reader yet, and the words say so.
		const asked = {
			mail: "confirm" as const,
			total: 3,
			added: 2,
			existing: 1,
			unsubscribed: 0,
			invalid: 0,
			confirmationsQueued: 2,
		};
		expect(importSummary({ ...asked, dryRun: false })).toBe(
			"2 new addresses asked to confirm, no reader before the link is clicked, 1 already on the list, 2 confirmation emails queued. 3 rows read."
		);
		expect(importSummary({ ...asked, dryRun: true })).toBe(
			"Dry run, nothing written: 2 new addresses to ask to confirm, 1 already on the list, 2 confirmation emails to queue. 3 rows read."
		);
		expect(
			importCounts({ ...counts, dryRun: true }).map((count) => count.value)
		).toEqual([6, 2, 1, 1]);
	});

	it("says what a test email's links do while the public pages are off", () => {
		expect(TEST_MAIL_PUBLIC_OFF).toContain("NEWSLETTER_PUBLIC_ENABLED");
		expect(TEST_MAIL_PUBLIC_OFF).toContain(
			'view in browser and settings links of a test email answer "Page not found" until they are on'
		);
		expect(TEST_MAIL_PUBLIC_OFF).toContain("Its unsubscribe link works.");
		expect(TEST_MAIL_PUBLIC_OFF).not.toMatch(EM_DASH);
	});

	it("names why a send did not start", () => {
		expect(sendRefusal("NEWSLETTER_SEND_ENABLED is not true")).toBe(
			"The send did not start. NEWSLETTER_SEND_ENABLED is not true."
		);
		expect(sendRefusal("It was sent already")).toBe(
			"The send did not start. It was sent already."
		);
		expect(sendRefusal("The send did not start")).toBe(
			"The send did not start."
		);
		expect(sendRefusal(undefined)).toBe("The send did not start.");
	});

	it("shows the day a reader joined in the newsletter time zone", () => {
		expect(readerDay("2026-12-04T17:30:00.000Z", "Asia/Singapore")).toBe(
			formatDay("2026-12-05")
		);
		expect(readerDay("2026-12-04T17:30:00.000Z", undefined)).toBe(
			formatDay("2026-12-04")
		);
		expect(readerDay(undefined, "Asia/Singapore")).toBe("–");
	});
});
