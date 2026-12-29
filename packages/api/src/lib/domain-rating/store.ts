import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type {
	DomainRatingOutcome,
	DomainRatingOverview,
	DomainRatingPoint,
} from "@updatenight/types/domain-rating";
import { connectedDb } from "../connected-db.ts";
import {
	DOMAIN_RATING_SCALE,
	DOMAIN_RATING_SOURCE,
	domainRatingConfig,
	domainRatingMailOn,
	type EnvSource,
	ratedDomain,
} from "./config.ts";
import type { Rating } from "./open-page-rank.ts";

/** The chart goes back a year; the all-time high looks at every day. */
export const HISTORY_DAYS = 365;

export interface RatingStore {
	/** Stores the day's score. False when the day has one already. */
	addScore(domain: string, day: string, rating: Rating): Promise<boolean>;
	/**
	 * Takes the day's one request. False when it was taken before, unless
	 * `again` asks for one more.
	 */
	claimCheck(
		domain: string,
		day: string,
		at: Date,
		again: boolean
	): Promise<boolean>;
	/** Takes the one email about the day's high. False when it was taken. */
	claimHighMail(domain: string, day: string, at: Date): Promise<boolean>;
	endCheck(
		domain: string,
		day: string,
		outcome: DomainRatingOutcome
	): Promise<void>;
	/** The highest score of the days before `day`, null when there is none. */
	highBefore(domain: string, day: string): Promise<number | null>;
	/** Gives the email back after a send that failed. */
	releaseHighMail(domain: string, day: string): Promise<void>;
	scoreOn(domain: string, day: string): Promise<number | null>;
}

/** The database, with the unique indexes the job counts on in place. */
async function ratingDb() {
	const db = await connectedDb();
	await Promise.all([db.DomainRating.init(), db.DomainRatingCheck.init()]);
	return db;
}

/** Runs an insert. False when the unique index says it is there already. */
async function inserted(insert: () => Promise<unknown>): Promise<boolean> {
	try {
		await insert();
		return true;
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

export const ratingStore: RatingStore = {
	async addScore(domain, day, rating) {
		const { DomainRating } = await ratingDb();
		return await inserted(() =>
			DomainRating.create({ domain, day, ...rating })
		);
	},

	async claimCheck(domain, day, at, again) {
		const { DomainRatingCheck } = await ratingDb();
		const first = await inserted(() =>
			DomainRatingCheck.create({ domain, day, startedAt: at })
		);
		if (first || !again) {
			return first;
		}
		await DomainRatingCheck.updateOne(
			{ domain, day },
			{ $set: { startedAt: at }, $unset: { outcome: 1 } }
		);
		return true;
	},

	async claimHighMail(domain, day, at) {
		const { DomainRating } = await ratingDb();
		const result = await DomainRating.updateOne(
			{ domain, day, highMailAt: null },
			{ $set: { highMailAt: at } }
		);
		return result.modifiedCount === 1;
	},

	async endCheck(domain, day, outcome) {
		const { DomainRatingCheck } = await ratingDb();
		await DomainRatingCheck.updateOne({ domain, day }, { $set: { outcome } });
	},

	async highBefore(domain, day) {
		const { DomainRating } = await ratingDb();
		const row = await DomainRating.findOne({ domain, day: { $lt: day } })
			.sort({ score: -1 })
			.select("score")
			.lean<{ score: number } | null>();
		return row?.score ?? null;
	},

	async releaseHighMail(domain, day) {
		const { DomainRating } = await ratingDb();
		await DomainRating.updateOne(
			{ domain, day },
			{ $unset: { highMailAt: 1 } }
		);
	},

	async scoreOn(domain, day) {
		const { DomainRating } = await ratingDb();
		const row = await DomainRating.findOne({ domain, day })
			.select("score")
			.lean<{ score: number } | null>();
		return row?.score ?? null;
	},
};

type RatingRow = DomainRatingPoint & { asOf?: string | null };

/** What the admin page shows. Reads the database only, never the source. */
export async function domainRatingOverview(
	source: EnvSource = process.env
): Promise<DomainRatingOverview> {
	const domain = ratedDomain(source);
	const settings = {
		configured: domainRatingConfig(source) !== null,
		domain,
		mailOn: domainRatingMailOn(source),
		scale: DOMAIN_RATING_SCALE,
		source: DOMAIN_RATING_SOURCE,
	};
	if (!domain) {
		return {
			...settings,
			current: null,
			high: null,
			history: [],
			lastCheck: null,
		};
	}
	const { DomainRating, DomainRatingCheck } = await connectedDb();
	const [newest, high, lastCheck] = await Promise.all([
		DomainRating.find({ domain })
			.sort({ day: -1 })
			.limit(HISTORY_DAYS)
			.select("day score asOf")
			.lean<RatingRow[]>(),
		DomainRating.findOne({ domain })
			.sort({ score: -1, day: 1 })
			.select("day score")
			.lean<DomainRatingPoint | null>(),
		DomainRatingCheck.findOne({ domain, outcome: { $ne: null } })
			.sort({ day: -1 })
			.select("day outcome")
			.lean<{ day: string; outcome: DomainRatingOutcome } | null>(),
	]);
	const current = newest[0];
	return {
		...settings,
		current: current
			? {
					asOf: current.asOf ?? null,
					day: current.day,
					score: current.score,
				}
			: null,
		high: high ? { day: high.day, score: high.score } : null,
		history: newest.map(({ day, score }) => ({ day, score })).reverse(),
		lastCheck: lastCheck
			? { day: lastCheck.day, outcome: lastCheck.outcome }
			: null,
	};
}
