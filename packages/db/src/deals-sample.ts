/**
 * SAMPLE DATA, LOCAL ONLY. Puts made-up deals into the seeded campaigns so
 * /deals and the admin pages have something to show on a developer machine
 * and in screenshots. Every sample merchant lives on the reserved ".example"
 * domain, so a sample deal is easy to spot and to remove. The script refuses
 * to run unless DATABASE_URL points at this machine. Never run it on prod.
 *
 *   bun run packages/db/src/deals-sample.ts           add the sample deals
 *   bun run packages/db/src/deals-sample.ts --remove  delete them again
 *
 * Run the campaign seed (deals-seed.ts) first.
 */
import type { CreateDealInput } from "./deals.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A sample merchant URL: any host under the reserved .example domain. */
export const SAMPLE_MERCHANT_URL_PATTERN = /^https:\/\/[a-z0-9.-]+\.example\//;

/** The hosts of a mongodb:// URL (mongodb+srv never names a local host). */
const MONGO_HOSTS_PATTERN = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/;

/** True only for a mongodb:// URL whose every host is this machine. */
export function isLocalDatabaseUrl(databaseUrl: string): boolean {
	const match = MONGO_HOSTS_PATTERN.exec(databaseUrl);
	if (!match?.[1]) {
		return false;
	}
	return match[1].split(",").every((hostAndPort) => {
		const host = hostAndPort.startsWith("[")
			? hostAndPort.slice(0, hostAndPort.indexOf("]") + 1)
			: (hostAndPort.split(":")[0] ?? "");
		return LOCAL_HOSTS.has(host.toLowerCase());
	});
}

type SampleDeal = Omit<CreateDealInput, "campaignId"> & {
	campaignSlug: string;
};

const DECEMBER_START = "2026-12-01T00:00:00.000Z";
const DECEMBER_END = "2026-12-12T16:00:00.000Z";
const BFCM_START = "2027-11-26T00:00:00.000Z";
const BFCM_END = "2027-11-30T08:00:00.000Z";

export const SAMPLE_DEALS: readonly SampleDeal[] = [
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Notes",
		merchantUrl: "https://notes.example/",
		dealUrl: "https://notes.example/pricing?sale=1212",
		kind: "software",
		category: "productivity",
		countries: ["WW"],
		headline: "Sample: 50% off the first year of Notes Pro",
		discountPercent: 50,
		code: "SAMPLE1212",
		featured: "hero",
		status: "published",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Kopi Roasters",
		merchantUrl: "https://kopi.example/",
		dealUrl: "https://kopi.example/shop/1212",
		kind: "shop",
		category: "food-and-drink",
		countries: ["SG"],
		headline: "Sample: 12% off all beans, free delivery in Singapore",
		discountPercent: 12,
		code: "KOPI12",
		featured: "featured",
		status: "published",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Deploy",
		merchantUrl: "https://deploy.example/",
		dealUrl: "https://deploy.example/1212",
		kind: "software",
		category: "developer-tools",
		countries: ["SG", "MY", "ID"],
		headline: "Sample: three months of the team plan for the price of one",
		featured: "pass",
		status: "published",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Batik House",
		merchantUrl: "https://batik.example/",
		dealUrl: "https://batik.example/sale",
		kind: "shop",
		category: "fashion",
		countries: ["MY"],
		headline: "Sample: 30% off batik shirts in Malaysia",
		discountPercent: 30,
		status: "published",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Design Kit",
		merchantUrl: "https://designkit.example/",
		dealUrl: "https://designkit.example/deal",
		kind: "software",
		category: "design",
		countries: ["WW"],
		headline: "Sample: 25% off the lifetime licence",
		discountPercent: 25,
		code: "KIT25",
		status: "published",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Draft Merchant",
		merchantUrl: "https://draft.example/",
		dealUrl: "https://draft.example/offer",
		kind: "software",
		category: "productivity",
		countries: ["SG"],
		headline: "Sample: a draft deal waiting for review",
		discountPercent: 15,
		status: "draft",
		startsAt: DECEMBER_START,
		endsAt: DECEMBER_END,
	},
	{
		campaignSlug: "12-12-2026",
		merchantName: "Sample Ended Sale",
		merchantUrl: "https://ended.example/",
		dealUrl: "https://ended.example/early-bird",
		kind: "shop",
		category: "fashion",
		countries: ["SG"],
		headline: "Sample: an early bird deal that has ended",
		discountPercent: 20,
		status: "expired",
		startsAt: "2026-11-20T00:00:00.000Z",
		endsAt: "2026-11-25T00:00:00.000Z",
	},
	{
		campaignSlug: "bfcm-2027",
		merchantName: "Sample Notes",
		merchantUrl: "https://notes.example/",
		dealUrl: "https://notes.example/pricing?sale=bfcm2027",
		kind: "software",
		category: "productivity",
		countries: ["WW"],
		headline: "Sample: 40% off Notes Pro for Black Friday",
		discountPercent: 40,
		status: "draft",
		startsAt: BFCM_START,
		endsAt: BFCM_END,
	},
];

async function main(): Promise<void> {
	const databaseUrl = process.env.DATABASE_URL ?? "";
	if (!isLocalDatabaseUrl(databaseUrl)) {
		console.error(
			"Refusing to run: the sample deals are for a local database only (DATABASE_URL must point at localhost)."
		);
		process.exit(2);
	}
	const { Campaign, connectMongo, createDeal, Deal } = await import(
		"./index.ts"
	);
	const mongo = await connectMongo();
	try {
		if (process.argv.includes("--remove")) {
			const removed = await Deal.deleteMany({
				merchantUrl: { $regex: SAMPLE_MERCHANT_URL_PATTERN.source },
			});
			console.log(`Sample deals removed: ${removed.deletedCount}.`);
			return;
		}
		let created = 0;
		let existing = 0;
		for (const { campaignSlug, ...deal } of SAMPLE_DEALS) {
			const campaign = (await Campaign.findOne({ slug: campaignSlug })
				.select("_id")
				.lean()) as { _id: unknown } | null;
			if (!campaign) {
				throw new Error(
					`Campaign ${campaignSlug} is missing, run deals-seed.ts first`
				);
			}
			const result = await createDeal(
				{ ...deal, campaignId: String(campaign._id) },
				{ source: "admin" }
			);
			if (result.created) {
				created += 1;
			} else {
				existing += 1;
			}
		}
		console.log(`Sample deals: ${created} created, ${existing} already there.`);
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
