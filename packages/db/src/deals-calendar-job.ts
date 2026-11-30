/**
 * The daily deals calendar job. It moves campaigns forward (upcoming to
 * open when inviteAt is reached, open to closed at endsAt) and expires
 * deals past their own endsAt or past the end of their campaign. It sends
 * no email: invites and reminders belong to the mail sender, which runs on
 * its own behind its own flag.
 *
 * On the operator machine or by hand (DATABASE_URL set):
 *   bun run packages/db/src/deals-calendar-job.ts [--dry-run]
 * On the prod host the same run is POST /api/cron/deals-calendar with the
 * x-cron-secret header (see SETUP.md, "Deals calendar"), because the server
 * image holds only the built API, not this source file.
 */
import type { CampaignStatus } from "@updatenight/types/deals";
import { campaignStatusAt, isLaterCampaignStatus } from "./deals-calendar.ts";
import { Campaign } from "./models/campaign.model.ts";
import { Deal } from "./models/deal.model.ts";

/** Deal states the job may move to expired. */
const EXPIRABLE_DEAL_STATUSES = ["draft", "published"];

export interface CampaignMove {
	from: CampaignStatus;
	slug: string;
	to: CampaignStatus;
}

export interface DealsCalendarResult {
	/** Campaigns moved forward (or that would be, in a dry run). */
	campaigns: CampaignMove[];
	/** Deals expired because their campaign has ended. */
	dealsExpiredCampaignEnded: number;
	/** Deals expired because their own endsAt has passed. */
	dealsExpiredPastEnd: number;
	dryRun: boolean;
	now: string;
}

interface StoredCampaign {
	_id: unknown;
	endsAt: Date;
	inviteAt: Date;
	slug: string;
	status: CampaignStatus;
}

/**
 * The campaign moves the calendar makes at `now`: only forward, so an
 * admin who reopens a campaign by hand keeps it open until its dates pass
 * again. Pure, for tests.
 */
export function planCampaignMoves(
	campaigns: readonly StoredCampaign[],
	now: Date
): (CampaignMove & { id: unknown })[] {
	const moves: (CampaignMove & { id: unknown })[] = [];
	for (const campaign of campaigns) {
		const next = campaignStatusAt(campaign, now);
		if (isLaterCampaignStatus(next, campaign.status)) {
			moves.push({
				id: campaign._id,
				slug: campaign.slug,
				from: campaign.status,
				to: next,
			});
		}
	}
	return moves;
}

/** Deals whose own end has passed. */
export function dealsPastEndFilter(now: Date): Record<string, unknown> {
	return { status: { $in: EXPIRABLE_DEAL_STATUSES }, endsAt: { $lte: now } };
}

/** Deals of campaigns that have ended. */
export function dealsOfEndedCampaignsFilter(
	campaignIds: unknown[]
): Record<string, unknown> {
	return {
		status: { $in: EXPIRABLE_DEAL_STATUSES },
		campaignId: { $in: campaignIds },
	};
}

/**
 * Runs the calendar once. The caller connects to Mongo first. A dry run
 * counts what it would change and writes nothing. Safe to run more than
 * once a day: a second run finds nothing left to do.
 */
export async function runDealsCalendar(
	options: { dryRun?: boolean; now?: Date } = {}
): Promise<DealsCalendarResult> {
	const now = options.now ?? new Date();
	const dryRun = options.dryRun ?? false;

	const active = (await Campaign.find({ status: { $ne: "closed" } })
		.select("slug status inviteAt endsAt")
		.lean()) as unknown as StoredCampaign[];
	const moves = planCampaignMoves(active, now);
	const applied: CampaignMove[] = [];
	for (const move of moves) {
		if (!dryRun) {
			// Only from the state it was read in, so a parallel admin edit wins.
			const write = await Campaign.updateOne(
				{ _id: move.id, status: move.from },
				{ $set: { status: move.to } }
			);
			if (write.modifiedCount === 0) {
				continue;
			}
		}
		applied.push({ slug: move.slug, from: move.from, to: move.to });
	}

	const pastEnd = dealsPastEndFilter(now);
	const ended = (await Campaign.find({ endsAt: { $lte: now } })
		.select("_id")
		.lean()) as { _id: unknown }[];
	const endedFilter = dealsOfEndedCampaignsFilter(ended.map((row) => row._id));

	let dealsExpiredPastEnd: number;
	let dealsExpiredCampaignEnded: number;
	if (dryRun) {
		dealsExpiredPastEnd = await Deal.countDocuments(pastEnd);
		dealsExpiredCampaignEnded =
			ended.length === 0
				? 0
				: await Deal.countDocuments({
						...endedFilter,
						endsAt: { $gt: now },
					});
	} else {
		const expire = { $set: { status: "expired" } };
		dealsExpiredPastEnd = (await Deal.updateMany(pastEnd, expire))
			.modifiedCount;
		dealsExpiredCampaignEnded =
			ended.length === 0
				? 0
				: (await Deal.updateMany(endedFilter, expire)).modifiedCount;
	}

	return {
		now: now.toISOString(),
		dryRun,
		campaigns: applied,
		dealsExpiredPastEnd,
		dealsExpiredCampaignEnded,
	};
}

/** One log line per change, then a total. */
export function describeDealsCalendar(result: DealsCalendarResult): string[] {
	const prefix = result.dryRun ? "[dry run] would move" : "moved";
	const lines = result.campaigns.map(
		(move) =>
			`Deals calendar: ${prefix} ${move.slug} ${move.from} to ${move.to}`
	);
	const verb = result.dryRun ? "would expire" : "expired";
	lines.push(
		`Deals calendar at ${result.now}: ${result.campaigns.length} campaign(s) moved, ${verb} ${result.dealsExpiredPastEnd} deal(s) past their end and ${result.dealsExpiredCampaignEnded} of ended campaigns. No email sent.`
	);
	return lines;
}

async function main(): Promise<void> {
	const dryRun = process.argv.includes("--dry-run");
	const { connectMongo } = await import("./index.ts");
	const mongo = await connectMongo();
	try {
		const result = await runDealsCalendar({ dryRun });
		for (const line of describeDealsCalendar(result)) {
			console.log(line);
		}
	} finally {
		await mongo.disconnect();
	}
}

if (process.argv[1] === import.meta.filename) {
	main().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}
