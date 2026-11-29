/**
 * Seeds the deals campaigns: 12.12 2026 and BFCM 2027. Safe to run again
 * and again: a campaign is only inserted when its slug is not there yet, so
 * an admin's later edits stay. Runs against DATABASE_URL.
 *
 *   bun run packages/db/src/deals-seed.ts
 */
import {
	type CampaignStatus,
	type DealKind,
	SEA_COUNTRIES,
	WORLDWIDE,
} from "@updatenight/types/deals";
import { campaignSchedule } from "./deals.ts";
import { campaignStatusAt } from "./deals-calendar.ts";
import { Campaign } from "./models/campaign.model.ts";

export interface CampaignSeed {
	countries: string[];
	description: string;
	endsAt: Date;
	kinds: DealKind[];
	name: string;
	slug: string;
	startsAt: Date;
}

export const DEAL_CAMPAIGN_SEEDS: readonly CampaignSeed[] = [
	{
		slug: "12-12-2026",
		name: "12.12 2026",
		description:
			"The 12.12 sale in Singapore and Southeast Asia: software and shop deals for 12 December.",
		// 12 Dec 2026, 00:00 to 24:00 Singapore time (UTC+8).
		startsAt: new Date("2026-12-11T16:00:00.000Z"),
		endsAt: new Date("2026-12-12T16:00:00.000Z"),
		countries: [...SEA_COUNTRIES],
		kinds: ["software", "shop"],
	},
	{
		slug: "bfcm-2027",
		name: "Black Friday and Cyber Monday 2027",
		description:
			"Black Friday to Cyber Monday, worldwide: software and shop deals from Friday 26 to Monday 29 November 2027.",
		// Friday 26 Nov 2027 00:00 UTC to the end of Monday 29 Nov in US
		// Pacific time (UTC-8), so the whole Cyber Monday is in.
		startsAt: new Date("2027-11-26T00:00:00.000Z"),
		endsAt: new Date("2027-11-30T08:00:00.000Z"),
		countries: [WORLDWIDE],
		kinds: ["software", "shop"],
	},
];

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
	existing: string[];
	inserted: string[];
}

/** Inserts the campaigns whose slug is missing. The caller connects first. */
export async function seedDealCampaigns(
	now: Date = new Date(),
	seeds: readonly CampaignSeed[] = DEAL_CAMPAIGN_SEEDS
): Promise<CampaignSeedResult> {
	const result: CampaignSeedResult = { inserted: [], existing: [] };
	for (const seed of seeds) {
		const write = await Campaign.updateOne(
			{ slug: seed.slug },
			{ $setOnInsert: campaignSeedDocument(seed, now) },
			{ upsert: true }
		);
		(write.upsertedCount > 0 ? result.inserted : result.existing).push(
			seed.slug
		);
	}
	return result;
}

async function main(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	const mongo = await connectMongo();
	try {
		const result = await seedDealCampaigns();
		console.log(
			`Deal campaigns: ${result.inserted.length} inserted (${result.inserted.join(", ") || "none"}), ${result.existing.length} already there (${result.existing.join(", ") || "none"}).`
		);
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
