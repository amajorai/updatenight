import { describe, expect, it } from "bun:test";
import { EMPTY_ISSUE_STATS } from "@updatenight/types/newsletter";
import {
	countPaidDailyReaders,
	type IssueRow,
	issueStats,
	type SubscriberRow,
	subscriberCsvLine,
	toAdminIssue,
	toAdminSubscriber,
	toIssueWithStats,
} from "./stats-rows.ts";

const ID = { toString: () => "64b000000000000000000001" };

function issueRow(fields: Partial<IssueRow> = {}): IssueRow {
	return {
		_id: ID,
		kind: "weekly",
		periodKey: "2026-12-05",
		slug: "weekly-2026-12-05",
		status: "sent",
		sentAt: new Date("2026-12-05T02:00:00.000Z"),
		content: { subject: "Seven tools", preheader: "And the news" },
		stats: { recipients: 10, delivered: 9, opened: 4 },
		...fields,
	};
}

function subscriberRow(fields: Partial<SubscriberRow> = {}): SubscriberRow {
	return {
		_id: ID,
		email: "ann@example.com",
		status: "active",
		source: "site",
		weekly: true,
		daily: false,
		confirmedAt: new Date("2026-11-01T00:00:00.000Z"),
		createdAt: new Date("2026-10-31T00:00:00.000Z"),
		...fields,
	};
}

describe("issue rows", () => {
	it("fills every counter, zero where the row has none", () => {
		expect(issueStats(undefined)).toEqual(EMPTY_ISSUE_STATS);
		expect(issueStats({ opens: 3, clicks: Number.NaN })).toEqual({
			...EMPTY_ISSUE_STATS,
			opens: 3,
		});
	});

	it("lists an issue with string ids and times", () => {
		expect(toIssueWithStats(issueRow())).toEqual({
			id: "64b000000000000000000001",
			kind: "weekly",
			periodKey: "2026-12-05",
			slug: "weekly-2026-12-05",
			status: "sent",
			subject: "Seven tools",
			preheader: "And the news",
			sentAt: "2026-12-05T02:00:00.000Z",
			stats: { ...EMPTY_ISSUE_STATS, recipients: 10, delivered: 9, opened: 4 },
		});
	});

	it("gives the banner without what only the server needs", () => {
		const banner = {
			alt: "Weekly digest, 5 December 2026.",
			height: 630,
			url: "https://pictures.example.com/newsletter/weekly-1.jpg",
			width: 1200,
		};
		const row = issueRow({
			banner: { ...banner, madeAt: new Date(0), take: 2 },
		});
		expect(toIssueWithStats(row).banner).toEqual(banner);
		expect(toAdminIssue(row).banner).toEqual(banner);
		expect(toIssueWithStats(issueRow())).not.toHaveProperty("banner");
	});

	it("answers a draft with empty lists, its links and the fixed writer", () => {
		const issue = toAdminIssue(
			issueRow({
				status: "draft",
				sentAt: undefined,
				links: [
					{
						url: "https://app.updatenight.com/tools/x",
						label: "X",
						section: "tool",
						clicks: 3,
						uniqueClicks: 2,
					},
				],
			})
		);
		expect(issue.sentAt).toBeNull();
		expect(issue.content).toEqual({
			subject: "Seven tools",
			preheader: "And the news",
			intro: "",
			tools: [],
			news: [],
			trending: [],
		});
		expect(issue.links).toHaveLength(1);
		expect(issue.writer).toBe("rules");
		expect(issue.haltReason).toBeNull();
	});
});

describe("subscriber rows", () => {
	it("answers a reader with the emails they got", () => {
		expect(toAdminSubscriber(subscriberRow(), 6)).toEqual({
			id: "64b000000000000000000001",
			email: "ann@example.com",
			status: "active",
			source: "site",
			weekly: true,
			daily: false,
			confirmedAt: "2026-11-01T00:00:00.000Z",
			createdAt: "2026-10-31T00:00:00.000Z",
			received: 6,
		});
	});

	it("dates an imported reader from the day they joined the old list", () => {
		const row = subscriberRow({
			source: "substack",
			importedCreatedAt: new Date("2024-03-01T00:00:00.000Z"),
		});
		expect(toAdminSubscriber(row, 0).createdAt).toBe(
			"2024-03-01T00:00:00.000Z"
		);
	});

	it("writes one CSV line per reader and guards formula cells", () => {
		expect(subscriberCsvLine(subscriberRow())).toBe(
			"ann@example.com,active,true,false,site,2026-11-01T00:00:00.000Z,2026-10-31T00:00:00.000Z\r\n"
		);
		const odd = subscriberCsvLine(
			subscriberRow({ email: "=cmd@example.com", confirmedAt: null })
		);
		expect(odd.startsWith("'=cmd@example.com,active,true,false,site,,")).toBe(
			true
		);
	});
});

describe("countPaidDailyReaders", () => {
	it("counts readers whose account's plan includes the daily", () => {
		const plans = [
			{ userId: "u1", tier: "pro" },
			{ userId: "u2", tier: "free" },
			{ userId: "u3", tier: "lifetime" },
		];
		const count = countPaidDailyReaders(
			["u1", "u2", "u3", "u4", undefined],
			plans,
			(plan) => plan.tier ?? "free",
			(tier) => tier !== "free"
		);
		expect(count).toBe(2);
	});
});
