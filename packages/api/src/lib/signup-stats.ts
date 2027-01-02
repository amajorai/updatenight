import { serverSiteUrl, siteHostOf } from "@updatenight/env/site";
import { TEST_EMAIL_PATTERN } from "./community-counts.ts";
import { type StatsRange, statsDayOf, statsWindow } from "./view-stats.ts";

/**
 * The sign-ups of the admin Stats page: how many real people made an account
 * each week, and how far the new ones came. Counts only, never who. The team
 * and test accounts are left out.
 */

const DAY_MS = 86_400_000;
/** The weeks the page lists, this one included. */
export const SIGN_UP_WEEKS = 8;

export interface SignUpWeek {
	/** Monday, as YYYY-MM-DD in Singapore. */
	from: string;
	signUps: number;
	/** Sunday of the same week. */
	to: string;
}

export interface SignUpStats {
	/** Of the accounts made in the range: how many took each step. */
	steps: { acted: number; confirmed: number; signedUp: number };
	/** Every real account there is. */
	total: number;
	/** Oldest first. */
	weeks: SignUpWeek[];
}

/** Mail hosts that only answer to tests of sending mail. */
const MAIL_TEST_DOMAINS = ["resend.dev", "simulator.amazonses.com"];
/** The stored role is one role or a comma list of them. */
const STAFF_ROLE = /(?:^|,)\s*(?:admin|editor)\s*(?:,|$)/;
const APP_HOST = /^(?:app|www)\./;
const PORT = /:\d+$/;

/** Matches an address at one of these domains or under it. */
function atDomains(domains: string[]): RegExp {
	const names = domains.map((name) => name.replaceAll(".", "\\.")).join("|");
	return new RegExp(`@(?:[^@]+\\.)?(?:${names})$`, "i");
}

/**
 * The accounts that are not ours: no staff, no address of the site itself,
 * no test address, and none of the ids in TEAM_ACCOUNT_IDS, for an account
 * of the team that nothing else gives away.
 */
export function realAccounts(
	env: Record<string, string | undefined> = process.env
): { $nor: Record<string, unknown>[] } {
	const site = siteHostOf(serverSiteUrl(env))
		.replace(PORT, "")
		.replace(APP_HOST, "");
	const team = (env.TEAM_ACCOUNT_IDS ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
	return {
		$nor: [
			{ email: { $regex: TEST_EMAIL_PATTERN } },
			{ email: { $regex: atDomains([site, ...MAIL_TEST_DOMAINS]) } },
			{ role: { $regex: STAFF_ROLE } },
			{ $expr: { $in: [{ $toString: "$_id" }, team] } },
		],
	};
}

/** The Mondays of the last weeks in Singapore, oldest first. */
export function weekDays(now: number): { from: string; to: string }[] {
	const { dates } = statsWindow(SIGN_UP_WEEKS * 7 + 6, now);
	// The list ends today, so the Monday of this week is at most 6 days back.
	const monday = dates.findLastIndex(
		(date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1
	);
	return Array.from({ length: SIGN_UP_WEEKS }, (_, index) => {
		const from = dates[monday - (SIGN_UP_WEEKS - 1 - index) * 7] as string;
		const sunday = Date.parse(`${from}T00:00:00Z`) + 6 * DAY_MS;
		return { from, to: new Date(sunday).toISOString().slice(0, 10) };
	});
}

interface AccountRow {
	_id: unknown;
	createdAt: Date;
	emailVerified?: boolean;
}

/** Counts the accounts made since `from` and those of each week. */
export function countAccounts(
	rows: readonly AccountRow[],
	from: Date,
	now: number
) {
	const perWeek = weekDays(now).map((week) => ({ ...week, signUps: 0 }));
	for (const row of rows) {
		const day = statsDayOf(row.createdAt.getTime());
		const week = perWeek.find((item) => item.from <= day && day <= item.to);
		if (week) {
			week.signUps += 1;
		}
	}
	const recent = rows.filter((row) => row.createdAt >= from);
	return {
		confirmed: recent.filter((row) => row.emailVerified).length,
		ids: recent.map((row) => String(row._id)),
		weeks: perWeek,
	};
}

/**
 * How many of these accounts did something: followed, saved, posted, liked,
 * or shared a project, launch, event, stack or tool.
 */
async function countActed(ids: string[]): Promise<number> {
	if (ids.length === 0) {
		return 0;
	}
	const {
		BuildEvent,
		CommunityPost,
		Follow,
		Launch,
		Save,
		SavedItem,
		SharedStack,
		ShowcaseProject,
		ToolRequest,
	} = await import("@updatenight/db");
	const mine = { $in: ids };
	const found: unknown[][] = await Promise.all([
		BuildEvent.distinct("organizerId", { organizerId: mine }),
		CommunityPost.distinct("authorId", { authorId: mine }),
		// Answers everyone who liked the same posts as well.
		CommunityPost.distinct("likedBy", { likedBy: mine }),
		Follow.distinct("followerId", { followerId: mine }),
		Launch.distinct("ownerId", { ownerId: mine }),
		Save.distinct("userId", { userId: mine }),
		SavedItem.distinct("userId", { userId: mine }),
		SharedStack.distinct("ownerId", { ownerId: mine }),
		ShowcaseProject.distinct("ownerId", { ownerId: mine }),
		ToolRequest.distinct("userId", { userId: mine }),
	]);
	const acted = new Set(found.flat().map(String));
	return ids.filter((id) => acted.has(id)).length;
}

/** The sign-ups of the last weeks, and the steps of the last `days` days. */
export async function signUpStats(
	days: StatsRange,
	now = Date.now()
): Promise<SignUpStats> {
	const { User } = await import("@updatenight/db");
	const { from } = statsWindow(days, now);
	// The weeks before this one plus the days of this one.
	const weeksFrom = statsWindow(SIGN_UP_WEEKS * 7, now).from;
	const since = from < weeksFrom ? from : weeksFrom;
	const real = realAccounts();
	// Aggregates, because the model does not know the role of an account.
	const [rows, all] = await Promise.all([
		User.aggregate<AccountRow>([
			{ $match: { ...real, createdAt: { $gte: since } } },
			{ $project: { createdAt: 1, emailVerified: 1 } },
		]),
		User.aggregate<{ count: number }>([{ $match: real }, { $count: "count" }]),
	]);
	const { confirmed, ids, weeks } = countAccounts(rows, from, now);
	return {
		steps: { acted: await countActed(ids), confirmed, signedUp: ids.length },
		total: all[0]?.count ?? 0,
		weeks,
	};
}
