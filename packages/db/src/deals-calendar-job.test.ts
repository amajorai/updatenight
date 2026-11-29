import { beforeEach, describe, expect, it, mock } from "bun:test";

type Row = Record<string, unknown> & { _id: string };
type Filter = Record<string, unknown>;

// In-memory Campaign and Deal collections that understand the filters the
// job builds: equality, $in, $ne and $lte.
function matches(row: Row, filter: Filter): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date)
		) {
			const ops = condition as {
				$gt?: Date;
				$in?: unknown[];
				$lte?: Date;
				$ne?: unknown;
			};
			if (ops.$in && !ops.$in.includes(value)) {
				return false;
			}
			if ("$ne" in ops && value === ops.$ne) {
				return false;
			}
			if (ops.$lte && !(value instanceof Date && value <= ops.$lte)) {
				return false;
			}
			if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
				return false;
			}
			return true;
		}
		return value === condition;
	});
}

let campaigns: Row[] = [];
let deals: Row[] = [];
let writes = 0;

function query(rows: () => Row[], filter: Filter) {
	return {
		select: () => ({
			lean: () => Promise.resolve(rows().filter((row) => matches(row, filter))),
		}),
	};
}

function updateMany(rows: () => Row[], filter: Filter, update: { $set: Row }) {
	writes++;
	let modifiedCount = 0;
	for (const row of rows()) {
		if (matches(row, filter)) {
			Object.assign(row, update.$set);
			modifiedCount++;
		}
	}
	return Promise.resolve({ modifiedCount });
}

mock.module("./models/campaign.model.ts", () => ({
	Campaign: {
		find: (filter: Filter) => query(() => campaigns, filter),
		updateOne: (filter: Filter, update: { $set: Row }) => {
			writes++;
			const row = campaigns.find((item) => matches(item, filter));
			if (row) {
				Object.assign(row, update.$set);
			}
			return Promise.resolve({ modifiedCount: row ? 1 : 0 });
		},
	},
}));
mock.module("./models/deal.model.ts", () => ({
	Deal: {
		countDocuments: (filter: Filter) =>
			Promise.resolve(deals.filter((row) => matches(row, filter)).length),
		updateMany: (filter: Filter, update: { $set: Row }) =>
			updateMany(() => deals, filter, update),
	},
}));

const { describeDealsCalendar, planCampaignMoves, runDealsCalendar } =
	await import("./deals-calendar-job.ts");

// 12.12 2026: invites 11 Nov, ends 12 Dec 24:00 SGT. BFCM 2027 far ahead.
const NOW = new Date("2026-11-29T01:00:00.000Z");
const LATE = new Date("2026-12-13T01:00:00.000Z");

function campaign(fields: Partial<Row>): Row {
	return {
		_id: "c1",
		slug: "12-12-2026",
		status: "upcoming",
		inviteAt: new Date("2026-11-11T16:00:00.000Z"),
		endsAt: new Date("2026-12-12T16:00:00.000Z"),
		...fields,
	};
}

function deal(fields: Partial<Row>): Row {
	return {
		_id: "d1",
		campaignId: "c1",
		status: "published",
		endsAt: new Date("2026-12-12T16:00:00.000Z"),
		...fields,
	};
}

beforeEach(() => {
	campaigns = [
		campaign({}),
		campaign({
			_id: "c2",
			slug: "bfcm-2027",
			inviteAt: new Date("2027-10-27T00:00:00.000Z"),
			endsAt: new Date("2027-11-30T08:00:00.000Z"),
		}),
	];
	deals = [
		deal({ _id: "live" }),
		deal({ _id: "short", endsAt: new Date("2026-11-28T00:00:00.000Z") }),
		deal({
			_id: "short-draft",
			status: "draft",
			endsAt: new Date("2026-11-28T00:00:00.000Z"),
		}),
		deal({
			_id: "next-year",
			campaignId: "c2",
			endsAt: new Date("2027-11-30T08:00:00.000Z"),
		}),
	];
	writes = 0;
});

function statusOf(id: string): unknown {
	return deals.find((row) => row._id === id)?.status;
}

describe("deals calendar job", () => {
	it("opens a campaign whose inviteAt has come and leaves a later one upcoming", async () => {
		const result = await runDealsCalendar({ now: NOW });
		expect(result.campaigns).toEqual([
			{ slug: "12-12-2026", from: "upcoming", to: "open" },
		]);
		expect(campaigns.map((row) => row.status)).toEqual(["open", "upcoming"]);
	});

	it("expires deals past their own end, drafts too, and keeps live ones", async () => {
		const result = await runDealsCalendar({ now: NOW });
		expect(result.dealsExpiredPastEnd).toBe(2);
		expect(result.dealsExpiredCampaignEnded).toBe(0);
		expect(statusOf("short")).toBe("expired");
		expect(statusOf("short-draft")).toBe("expired");
		expect(statusOf("live")).toBe("published");
		expect(statusOf("next-year")).toBe("published");
	});

	it("closes an ended campaign and expires its deals, even ones that run longer", async () => {
		deals.push(
			deal({ _id: "overrun", endsAt: new Date("2026-12-31T00:00:00.000Z") })
		);
		const result = await runDealsCalendar({ now: LATE });
		expect(result.campaigns).toEqual([
			{ slug: "12-12-2026", from: "upcoming", to: "closed" },
		]);
		expect(statusOf("overrun")).toBe("expired");
		expect(result.dealsExpiredCampaignEnded).toBe(1);
		expect(statusOf("next-year")).toBe("published");
	});

	it("finds nothing to do on a second run", async () => {
		await runDealsCalendar({ now: NOW });
		const again = await runDealsCalendar({ now: NOW });
		expect(again.campaigns).toEqual([]);
		expect(again.dealsExpiredPastEnd).toBe(0);
		expect(again.dealsExpiredCampaignEnded).toBe(0);
	});

	it("writes nothing in a dry run and counts each deal once", async () => {
		deals.push(
			deal({ _id: "overrun", endsAt: new Date("2026-12-31T00:00:00.000Z") })
		);
		const result = await runDealsCalendar({ now: LATE, dryRun: true });
		expect(writes).toBe(0);
		expect(result.campaigns).toEqual([
			{ slug: "12-12-2026", from: "upcoming", to: "closed" },
		]);
		// live, short, short-draft past their end; overrun by campaign end.
		expect(result.dealsExpiredPastEnd).toBe(3);
		expect(result.dealsExpiredCampaignEnded).toBe(1);
		expect(campaigns[0]?.status).toBe("upcoming");
		expect(statusOf("live")).toBe("published");
	});

	it("never moves a campaign back, so an admin's early open or early close stands", () => {
		// Opened by hand before inviteAt: the calendar says upcoming, keeps open.
		const openedEarly = campaign({ status: "open" }) as never;
		expect(
			planCampaignMoves([openedEarly], new Date("2026-11-01T00:00:00.000Z"))
		).toEqual([]);
		// Closed by hand during the campaign: the calendar says open, keeps closed.
		const closedEarly = campaign({ status: "closed" }) as never;
		expect(planCampaignMoves([closedEarly], NOW)).toEqual([]);
	});

	it("logs each move and says that it sent no email", () => {
		const lines = describeDealsCalendar({
			now: NOW.toISOString(),
			dryRun: false,
			campaigns: [{ slug: "12-12-2026", from: "upcoming", to: "open" }],
			dealsExpiredPastEnd: 2,
			dealsExpiredCampaignEnded: 0,
		});
		expect(lines[0]).toBe("Deals calendar: moved 12-12-2026 upcoming to open");
		expect(lines.at(-1)).toContain("No email sent.");
	});
});
