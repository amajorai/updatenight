/**
 * The numbers of the admin newsletter page: readers by status, the growth
 * of the list, readers by source and the issues with their stats. The math
 * lives in stats-math.ts; this file reads the rows.
 */
import { tierOfSubscription } from "@updatenight/config/subscription";
import {
	NewsletterIssue,
	NewsletterSubscriber,
	Subscription,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	AdminIssue,
	AdminNewsletterOverview,
	SubscriberCounts,
	SubscriberGrowthPoint,
} from "@updatenight/types/newsletter";
import { loadNewsletterSettings } from "./config.ts";
import { forYouEnabled } from "./for-you-switch.ts";
import { dailyIncluded } from "./run.ts";
import {
	countMap,
	GROWTH_DAYS,
	growthSeries,
	LEFT_STATUSES,
	recentDayKeys,
	sourceCounts,
	startOfLocalDay,
} from "./stats-math.ts";
import {
	countPaidDailyReaders,
	type IssueRow,
	type PlanRow,
	toAdminIssue,
	toIssueWithStats,
} from "./stats-rows.ts";

/** How many issues the overview lists, newest first. */
export const OVERVIEW_ISSUES = 30;

export type NewsletterOverviewCore = Omit<
	AdminNewsletterOverview,
	"automation" | "next"
>;

interface CountRow {
	_id: unknown;
	count: number;
}

async function subscriberCounts(now: Date): Promise<SubscriberCounts> {
	const [byStatus, weekly, dailyReaders, forYou] = await Promise.all([
		NewsletterSubscriber.aggregate<CountRow>([
			{ $group: { _id: "$status", count: { $sum: 1 } } },
		]),
		NewsletterSubscriber.countDocuments({ status: "active", weekly: true }),
		NewsletterSubscriber.find(
			{ status: "active", daily: true, userId: { $exists: true } },
			{ userId: 1 }
		).lean<{ userId?: unknown }[]>(),
		forYouEnabled()
			? NewsletterSubscriber.countDocuments({
					status: "active",
					forYou: true,
					userId: { $exists: true },
				})
			: null,
	]);
	const userIds = dailyReaders.map((row) => row.userId);
	const plans =
		userIds.length > 0
			? await Subscription.find(
					{ userId: { $in: userIds } },
					{ userId: 1, tier: 1, status: 1, currentPeriodEnd: 1, expiresAt: 1 }
				).lean<PlanRow[]>()
			: [];
	const statuses = countMap(byStatus);
	return {
		active: statuses.get("active") ?? 0,
		pending: statuses.get("pending") ?? 0,
		unsubscribed: statuses.get("unsubscribed") ?? 0,
		bounced: statuses.get("bounced") ?? 0,
		complained: statuses.get("complained") ?? 0,
		weekly,
		daily: countPaidDailyReaders(
			userIds,
			plans,
			(plan) => tierOfSubscription(plan, now.getTime()),
			dailyIncluded
		),
		...(forYou === null ? {} : { forYou }),
	};
}

/**
 * Who joined and who left per local day of the last GROWTH_DAYS days. A
 * reader joins when the address is confirmed and leaves at the first of
 * unsubscribing, bouncing or complaining, while the status still says so
 * (a reader that came back is on the list again). A pending address never
 * was on the list.
 */
async function subscriberGrowth(
	now: Date,
	zone: string
): Promise<SubscriberGrowthPoint[]> {
	const days = recentDayKeys(now, zone, GROWTH_DAYS);
	const start = startOfLocalDay(days[0] as string, zone);
	const dayOf = (field: string) => ({
		$dateToString: { format: "%Y-%m-%d", date: field, timezone: zone },
	});
	const [facets] = await NewsletterSubscriber.aggregate<{
		before: { count: number }[];
		joined: CountRow[];
		left: CountRow[];
	}>([
		{ $match: { status: { $ne: "pending" }, confirmedAt: { $type: "date" } } },
		{
			$project: {
				joined: "$confirmedAt",
				left: {
					$cond: [
						{ $in: ["$status", [...LEFT_STATUSES]] },
						{
							// Never before the join, and the row's last change when
							// the status has no date of its own.
							$max: [
								"$confirmedAt",
								{
									$ifNull: [
										{
											$min: ["$unsubscribedAt", "$bouncedAt", "$complainedAt"],
										},
										"$updatedAt",
									],
								},
							],
						},
						null,
					],
				},
			},
		},
		{
			$facet: {
				before: [
					{
						$match: {
							joined: { $lt: start },
							$or: [{ left: null }, { left: { $gte: start } }],
						},
					},
					{ $count: "count" },
				],
				joined: [
					{ $match: { joined: { $gte: start } } },
					{ $group: { _id: dayOf("$joined"), count: { $sum: 1 } } },
				],
				left: [
					{ $match: { left: { $gte: start } } },
					{ $group: { _id: dayOf("$left"), count: { $sum: 1 } } },
				],
			},
		},
	]);
	return growthSeries(
		days,
		facets?.before[0]?.count ?? 0,
		countMap(facets?.joined ?? []),
		countMap(facets?.left ?? [])
	);
}

/**
 * Everything of the overview except the automation settings and the next
 * send times, which the route adds from the orchestrator.
 */
export async function newsletterOverview(
	now: Date = new Date()
): Promise<NewsletterOverviewCore> {
	const { timezone } = loadNewsletterSettings();
	const [counts, growth, bySource, issues] = await Promise.all([
		subscriberCounts(now),
		subscriberGrowth(now, timezone),
		NewsletterSubscriber.aggregate<CountRow>([
			{ $match: { status: "active" } },
			{ $group: { _id: "$source", count: { $sum: 1 } } },
		]),
		NewsletterIssue.find({})
			.select(
				"kind periodKey slug status sentAt stats scheduledAt banner content.subject content.preheader"
			)
			.sort({ scheduledAt: -1, _id: -1 })
			.limit(OVERVIEW_ISSUES)
			.lean<IssueRow[]>(),
	]);
	return {
		counts,
		growth,
		sources: sourceCounts(bySource),
		issues: issues.map(toIssueWithStats),
	};
}

/** One issue with its words, links and numbers, or null for an unknown id. */
export async function issueDetail(id: string): Promise<AdminIssue | null> {
	if (!isObjectId(id)) {
		return null;
	}
	const row = await NewsletterIssue.findById(id).lean<IssueRow | null>();
	return row ? toAdminIssue(row) : null;
}
