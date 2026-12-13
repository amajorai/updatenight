/**
 * The weekly status line (outreach-1209 WEEKLY.md), Monday to Sunday SGT.
 */
import { DAY_MS } from "./config.ts";
import { sgtDayKey, sgtDayStart } from "./time.ts";

export interface WeeklyNumbers {
	/** Listings added after a "yes" (P2). */
	added: number;
	bounced: number;
	claimed: number;
	complaints: number;
	firsts: number;
	followUps: number;
	optOuts: number;
	/** Null when not paused, else for example "bounces 3 of 100, 5 hours". */
	paused: string | null;
	replies: number;
}

const MONDAY = 1;
const DAYS_PER_WEEK = 7;
const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/** Monday 00:00 SGT of the week containing `at`, and the next Monday. */
export function sgtWeekRange(at: Date): { end: Date; start: Date } {
	const dayStart = sgtDayStart(sgtDayKey(at));
	const weekday = new Date(dayStart.getTime() + 8 * 3_600_000).getUTCDay();
	const back = (weekday - MONDAY + DAYS_PER_WEEK) % DAYS_PER_WEEK;
	const start = new Date(dayStart.getTime() - back * DAY_MS);
	return { start, end: new Date(start.getTime() + DAYS_PER_WEEK * DAY_MS) };
}

function percent(part: number, whole: number, digits: number): string {
	return (whole === 0 ? 0 : (part / whole) * 100).toFixed(digits);
}

function dayLabel(at: Date): { day: number; month: string } {
	const key = sgtDayKey(at);
	return {
		day: Number(key.slice(8, 10)),
		month: MONTHS[Number(key.slice(5, 7)) - 1] ?? "",
	};
}

/** The line, for example "Outreach wk 1 (14-20 Dec): sent 100 ...". */
export function weeklyLine(
	weekNumber: number,
	weekStart: Date,
	numbers: WeeklyNumbers
): string {
	const mon = dayLabel(weekStart);
	const sun = dayLabel(new Date(weekStart.getTime() + 6 * DAY_MS));
	const range =
		mon.month === sun.month
			? `${mon.day}-${sun.day} ${sun.month}`
			: `${mon.day} ${mon.month}-${sun.day} ${sun.month}`;
	const sent = numbers.firsts + numbers.followUps;
	const pausedFor = `yes (${numbers.paused ?? ""})`;
	const paused = numbers.paused ? pausedFor : "no";
	return [
		`Outreach wk ${weekNumber} (${range}): sent ${sent} (${numbers.firsts} first, ${numbers.followUps} follow-ups),`,
		`replies ${numbers.replies} (${percent(numbers.replies, numbers.firsts, 0)}%),`,
		`listings added ${numbers.added}, claimed ${numbers.claimed},`,
		`opt-outs ${numbers.optOuts},`,
		`bounces ${percent(numbers.bounced, sent, 1)}%,`,
		`complaints ${percent(numbers.complaints, sent, 1)}%,`,
		`paused: ${paused}.`,
	].join(" ");
}
