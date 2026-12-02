/**
 * Real dependencies of the deals stages: the local database (DATABASE_URL),
 * the guarded fetch behind the polite fetch, and the AI backend (Claude
 * subscription pool, or OpenCode with AI_BACKEND=opencode) for the AI step.
 * Loaded on demand so the stage code and its tests need none of them.
 */

import type {
	DealsStageDeps,
	DealsStore,
	MerchantBrandRow,
	MerchantEntryRow,
	StoredCampaign,
} from "./deals.ts";
import { contactInsert } from "./deals.ts";
import { createPoliteFetcher } from "./deals-fetch.ts";

type DbModule = typeof import("@updatenight/db");

const ENTRY_FIELDS = {
	_id: 1,
	brandId: 1,
	categories: 1,
	homepageUrl: 1,
	name: 1,
	pricing: 1,
	repoUrl: 1,
	viewCount: 1,
};

export function mongoDealsStore(db: DbModule): DealsStore {
	return {
		async contactMerchantUrls() {
			const rows = (await db.MerchantContact.find({})
				.select({ merchantUrl: 1 })
				.lean()) as unknown as Array<{ merchantUrl: string }>;
			return new Set(rows.map((row) => row.merchantUrl));
		},
		async dealExists(campaignId, dealUrl) {
			return Boolean(await db.Deal.exists({ campaignId, dealUrl }));
		},
		async findCampaign(slug) {
			return (await db.Campaign.findOne({
				slug,
			}).lean()) as StoredCampaign | null;
		},
		async insertContact(contact) {
			const { filter, options, update } = contactInsert(contact);
			const result = await db.MerchantContact.updateOne(
				filter,
				update,
				options
			);
			return result.upsertedCount > 0;
		},
		async merchantRows() {
			const entries = (await db.Entry.find({
				status: "published",
				kind: { $ne: "component" },
			})
				.select(ENTRY_FIELDS)
				.lean()) as unknown as MerchantEntryRow[];
			const brands = (await db.Brand.find({
				website: { $nin: [null, ""] },
			})
				.select({ _id: 1, name: 1, website: 1 })
				.lean()) as unknown as MerchantBrandRow[];
			return { brands, entries };
		},
	};
}

/**
 * `ai` asks for the AI step; it runs on the OpenCode backend when that is
 * selected, else only when this machine has a Claude subscription login
 * (never an API key). Without either the stage uses rules only.
 */
export async function loadDealsDeps(options: {
	ai: boolean;
	stage: string;
}): Promise<DealsStageDeps> {
	const db = await import("@updatenight/db");
	const { env } = await import("@updatenight/env/server");
	const { fetchPublicHtml, fetchPublicText } = await import(
		"../component-libraries.ts"
	);
	const { StageLimitError } = await import("./deps.ts");
	const { aiBackendUsable } = await import("./claude-login.ts");
	const log = (line: string) => console.log(line);
	let aiExtract: DealsStageDeps["aiExtract"];
	let retryAtOf: (error: unknown) => Date | null = () => null;
	const ai = options.ai ? await import("@updatenight/ai") : null;
	// A wrong AI_BACKEND setting throws here, before any page is read.
	const backend = ai?.resolveAiBackend();
	if (ai && backend && aiBackendUsable(backend.kind)) {
		const { createDealsAi } = await import("./deals-ai.ts");
		aiExtract = createDealsAi(ai.queryObject, ai.CLAUDE_TRIAGE_MODEL_ID);
		retryAtOf = ai.aiLimitRetryAt;
	} else if (options.ai) {
		log(`${options.stage}: no Claude subscription login here, rules only`);
	}
	return {
		aiExtract,
		connect: db.connectMongo,
		createDeal: db.createDeal,
		fetcher: createPoliteFetcher({
			network: { fetchHtml: fetchPublicHtml, fetchText: fetchPublicText },
		}),
		githubToken: env.GITHUB_PUBLIC_TOKEN,
		limitError: (error) => {
			const retryAt = retryAtOf(error);
			return retryAt ? new StageLimitError(options.stage, retryAt) : undefined;
		},
		log,
		now: () => new Date(),
		store: mongoDealsStore(db),
	};
}
