import type { LaunchRecord, ShowcaseProjectRecord } from "@updatenight/db";
import type { ShowcaseProject as PublicProject } from "@updatenight/types";
import {
	addLaunchDays,
	LAUNCH_DAYS_AHEAD,
	LAUNCH_PAST_DAYS,
	LAUNCH_PLACES,
	LAUNCH_UPCOMING_DAYS,
	type LaunchDayGroup,
	type LaunchDayPlaces,
	type LaunchItem,
	type LaunchLane,
	type OwnLaunch,
} from "@updatenight/types/launches";
import { publicProject } from "../routes/community-public-shapes.ts";
import { LISTED } from "../routes/community-visibility.ts";

// What the launch pages read. A launch needs no job to go live or to end:
// every list compares its day with the day of the request.

const PLACES_PER_DAY = LAUNCH_PLACES.free + LAUNCH_PLACES.paid;
/** The own launches one page shows, newest day first. */
const MAX_OWN_LAUNCHES = 50;

type ListedLaunch = Pick<
	LaunchRecord,
	"_id" | "createdAt" | "day" | "likedBy" | "projectId"
>;

const LISTED_FIELDS = "createdAt day likedBy projectId";

/** Most votes first; a tie goes to the one that was scheduled earlier. */
function byVotes(left: ListedLaunch, right: ListedLaunch): number {
	return (
		right.likedBy.length - left.likedBy.length ||
		left.createdAt.getTime() - right.createdAt.getTime()
	);
}

/**
 * The launches as anyone sees them, with their projects. A project that is
 * hidden, or whose owner hid their profile, is left out.
 */
async function publicLaunches(
	rows: ListedLaunch[],
	viewerId?: string
): Promise<LaunchItem[]> {
	if (rows.length === 0) {
		return [];
	}
	const { ShowcaseProject } = await import("@updatenight/db");
	const projects = await ShowcaseProject.find({
		...LISTED,
		_id: { $in: [...new Set(rows.map((row) => row.projectId))] },
	}).lean<ShowcaseProjectRecord[]>();
	const byId = new Map(
		projects.map((project) => [project._id.toString(), project])
	);
	return [...rows].sort(byVotes).flatMap((row) => {
		const project = byId.get(row.projectId);
		return project
			? [
					{
						id: row._id.toString(),
						day: row.day,
						likeCount: row.likedBy.length,
						liked: viewerId ? row.likedBy.includes(viewerId) : false,
						// The dates become text in the JSON answer.
						project: publicProject(project) as unknown as PublicProject,
					},
				]
			: [];
	});
}

/** The launches by day, in the order of `days`. Empty days are left out. */
function groupByDay(
	items: readonly LaunchItem[],
	days: readonly string[]
): LaunchDayGroup[] {
	return days
		.map((day) => ({
			day,
			launches: items.filter((item) => item.day === day),
		}))
		.filter((group) => group.launches.length > 0);
}

function daysOf(rows: readonly ListedLaunch[]): string[] {
	return [...new Set(rows.map((row) => row.day))];
}

/** Today and the next days, in one read. */
export async function currentLaunches(today: string, viewerId?: string) {
	const { Launch } = await import("@updatenight/db");
	const rows = await Launch.find({
		status: "scheduled",
		day: { $gte: today, $lte: addLaunchDays(today, LAUNCH_UPCOMING_DAYS) },
	})
		.sort({ day: 1 })
		.limit((LAUNCH_UPCOMING_DAYS + 1) * PLACES_PER_DAY)
		.select(LISTED_FIELDS)
		.lean<ListedLaunch[]>();
	const items = await publicLaunches(rows, viewerId);
	return {
		launches: items.filter((item) => item.day === today),
		upcoming: groupByDay(
			items,
			daysOf(rows).filter((day) => day !== today)
		),
	};
}

/**
 * The launch days before `before`, newest first, and where the next page
 * starts. A day never holds more than its places, so one row more than a
 * full page of days shows whether older ones exist.
 */
export async function pastLaunches(before: string, viewerId?: string) {
	const { Launch } = await import("@updatenight/db");
	const rows = await Launch.find({ status: "scheduled", day: { $lt: before } })
		.sort({ day: -1 })
		.limit(LAUNCH_PAST_DAYS * PLACES_PER_DAY + 1)
		.select(LISTED_FIELDS)
		.lean<ListedLaunch[]>();
	const found = daysOf(rows);
	const days = found.slice(0, LAUNCH_PAST_DAYS);
	const items = await publicLaunches(
		rows.filter((row) => days.includes(row.day)),
		viewerId
	);
	return {
		past: groupByDay(items, days),
		older: found.length > days.length ? (days.at(-1) ?? null) : null,
	};
}

/** The places left on every day that can be chosen. */
export async function placesPerDay(
	today: string,
	now: Date
): Promise<LaunchDayPlaces[]> {
	const { Launch } = await import("@updatenight/db");
	const rows = await Launch.find({
		day: { $gte: today, $lte: addLaunchDays(today, LAUNCH_DAYS_AHEAD) },
		place: { $gte: 1 },
	})
		.select("day lane status holdExpiresAt")
		.lean<
			{ day: string; holdExpiresAt?: Date; lane: LaunchLane; status: string }[]
		>();
	const taken = new Map<string, number>();
	for (const row of rows) {
		// A hold that ran out is given back by the next booking.
		if (row.status === "held" && row.holdExpiresAt && row.holdExpiresAt < now) {
			continue;
		}
		const key = `${row.day}:${row.lane}`;
		taken.set(key, (taken.get(key) ?? 0) + 1);
	}
	const left = (day: string, lane: LaunchLane) =>
		Math.max(0, LAUNCH_PLACES[lane] - (taken.get(`${day}:${lane}`) ?? 0));
	return Array.from({ length: LAUNCH_DAYS_AHEAD + 1 }, (_, offset) => {
		const day = addLaunchDays(today, offset);
		return { day, freeLeft: left(day, "free"), paidLeft: left(day, "paid") };
	});
}

/** A launch can change its day until that day starts. */
export function canMove(row: LaunchRecord, today: string): boolean {
	return (
		row.status === "unplaced" || (row.status === "scheduled" && row.day > today)
	);
}

/** A launch can be taken back until its day is over. */
export function canCancel(row: LaunchRecord, today: string): boolean {
	return (
		row.status === "held" ||
		row.status === "unplaced" ||
		(row.status === "scheduled" && row.day >= today)
	);
}

/** A launch as its owner sees it: never the payment key or the order. */
export function ownLaunch(
	row: LaunchRecord,
	projectTitle: string,
	today: string
): OwnLaunch {
	const held = row.status === "held";
	return {
		id: row._id.toString(),
		canCancel: canCancel(row, today),
		canMove: canMove(row, today),
		day: row.day,
		lane: row.lane,
		projectId: row.projectId,
		projectTitle,
		status: row.status,
		...(held && row.checkoutUrl ? { checkoutUrl: row.checkoutUrl } : {}),
		...(held && row.holdExpiresAt
			? { holdExpiresAt: row.holdExpiresAt.toISOString() }
			: {}),
	};
}

/** The own launches that still say something: no canceled or unpaid ones. */
export async function ownLaunches(
	ownerId: string,
	today: string,
	now: Date
): Promise<OwnLaunch[]> {
	const { Launch, ShowcaseProject } = await import("@updatenight/db");
	const [rows, projects] = await Promise.all([
		Launch.find({
			ownerId,
			$or: [
				{ status: { $in: ["scheduled", "unplaced"] } },
				{ status: "held", holdExpiresAt: { $gte: now } },
			],
		})
			.sort({ day: -1 })
			.limit(MAX_OWN_LAUNCHES)
			.lean<LaunchRecord[]>(),
		ShowcaseProject.find({ ownerId })
			.select("title")
			.lean<Pick<ShowcaseProjectRecord, "_id" | "title">[]>(),
	]);
	const titles = new Map(
		projects.map((project) => [project._id.toString(), project.title])
	);
	return rows.map((row) =>
		ownLaunch(row, titles.get(row.projectId) ?? "Removed project", today)
	);
}
