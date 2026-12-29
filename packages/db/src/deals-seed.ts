/**
 * Seeds the deals campaigns: the next Black Friday and the next 12.12 (dates
 * in deals-seasons.ts). Safe to run again and again: a campaign is only
 * inserted when its slug is not there yet, so an admin's later edits stay.
 *
 * On the operator machine (DATABASE_URL set):
 *   bun run packages/db/src/deals-seed.ts [--dry-run]
 * On the prod host the same run is POST /api/cron/deals-seasons with the
 * x-cron-secret header (see SETUP.md, "Deals seasons"), because the server
 * image holds only the built API, not this source file.
 */
import type { CampaignStatus } from "@updatenight/types/deals";
import { runWhenStarted, withMongo } from "./db-script.ts";
import { campaignSchedule } from "./deals.ts";
import { campaignStatusAt } from "./deals-calendar.ts";
import { type CampaignSeed, upcomingSeasons } from "./deals-seasons.ts";
import { Campaign } from "./models/campaign.model.ts";

/** The document a seed inserts, with its invite and reminder times. */
export function campaignSeedDocument(
	seed: CampaignSeed,
	now: Date
): CampaignSeed & {
	inviteAt: Date;
	reminderAt: Date;
	status: CampaignStatus;
} {
	const schedule = campaignSchedule(seed.startsAt);
	return {
		...seed,
		countries: [...seed.countries],
		kinds: [...seed.kinds],
		...schedule,
		status: campaignStatusAt(
			{ endsAt: seed.endsAt, inviteAt: schedule.inviteAt },
			now
		),
	};
}

export interface CampaignSeedResult {
	dryRun: boolean;
	existing: string[];
	/** Campaigns inserted (or that would be, in a dry run). */
	inserted: string[];
}

/**
 * Inserts the next seasons whose slug is missing. The caller connects first.
 * A dry run only looks and writes nothing.
 */
export async function seedDealCampaigns(
	now: Date = new Date(),
	dryRun = false
): Promise<CampaignSeedResult> {
	const result: CampaignSeedResult = { dryRun, inserted: [], existing: [] };
	for (const seed of upcomingSeasons(now)) {
		let missing: boolean;
		if (dryRun) {
			missing = !(await Campaign.exists({ slug: seed.slug }));
		} else {
			const write = await Campaign.updateOne(
				{ slug: seed.slug },
				{ $setOnInsert: campaignSeedDocument(seed, now) },
				{ upsert: true }
			);
			missing = write.upsertedCount > 0;
		}
		(missing ? result.inserted : result.existing).push(seed.slug);
	}
	return result;
}

/** One log line with what a run inserted, or would insert. */
export function describeCampaignSeed(result: CampaignSeedResult): string {
	const verb = result.dryRun ? "would be inserted" : "inserted";
	return `Deal campaigns: ${result.inserted.length} ${verb} (${result.inserted.join(", ") || "none"}), ${result.existing.length} already there (${result.existing.join(", ") || "none"}).`;
}

runWhenStarted(import.meta.filename, () =>
	withMongo(async () => {
		const dryRun = process.argv.includes("--dry-run");
		console.log(
			describeCampaignSeed(await seedDealCampaigns(new Date(), dryRun))
		);
	})
);
