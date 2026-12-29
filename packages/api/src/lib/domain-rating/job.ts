import { serverSiteUrl } from "@updatenight/env/site";
import type { DomainRatingOutcome } from "@updatenight/types/domain-rating";
import { statsDayOf } from "../view-stats.ts";
import {
	DOMAIN_RATING_SCALE,
	DOMAIN_RATING_SOURCE,
	domainRatingConfig,
	type EnvSource,
} from "./config.ts";
import { fetchRating, type RatingAnswer } from "./open-page-rank.ts";
import type { RatingStore } from "./store.ts";

/**
 * The daily check of our domain rating: one request to the source per day,
 * one stored score per day. A day whose request failed gets no score. Safe
 * to run again at any time, also from two servers: the database says who
 * asks and who sends.
 */

export interface TeamNotice {
	subject: string;
	text: string;
}

export interface DomainRatingDeps {
	domain: string;
	log: (line: string) => void;
	/** Null while the email is switched off. */
	mail: ((notice: TeamNotice) => Promise<void>) | null;
	now: () => number;
	rate: () => Promise<RatingAnswer>;
	siteUrl: string;
	store: RatingStore;
}

export interface DomainRatingRun {
	/** Whether this run sent the email about a new high. */
	mailed: boolean;
	/** "already" when the day's request was made before. */
	outcome: DomainRatingOutcome | "already";
}

/** The email about a new high. The same high gives the same words. */
export function highNotice({
	before,
	domain,
	score,
	siteUrl,
}: {
	before: number;
	domain: string;
	score: number;
	siteUrl: string;
}): TeamNotice {
	return {
		subject: `[Update Night] Domain rating at a new high: ${score}`,
		text: [
			`${domain} now scores ${score} out of ${DOMAIN_RATING_SCALE}. The highest score before was ${before}.`,
			`Source: ${DOMAIN_RATING_SOURCE.name}.`,
			`History: ${siteUrl}/admin/domain-rating`,
		].join("\n\n"),
	};
}

/**
 * Emails the team when the day's score beats every earlier one. The first
 * score ever has nothing to beat. A send that failed is given back, so the
 * next run of the day tries it again.
 */
async function mailNewHigh(
	{ domain, log, mail, now, siteUrl, store }: DomainRatingDeps,
	day: string,
	score: number
): Promise<boolean> {
	if (!mail) {
		return false;
	}
	const before = await store.highBefore(domain, day);
	if (before === null || score <= before) {
		return false;
	}
	if (!(await store.claimHighMail(domain, day, new Date(now())))) {
		return false;
	}
	try {
		await mail(highNotice({ before, domain, score, siteUrl }));
		return true;
	} catch (error) {
		await store.releaseHighMail(domain, day);
		log(
			`the email about a new high was not sent: ${error instanceof Error ? error.message : String(error)}`
		);
		return false;
	}
}

export async function runDomainRating(
	deps: DomainRatingDeps,
	{ again = false }: { again?: boolean } = {}
): Promise<DomainRatingRun> {
	const { domain, log, now, rate, store } = deps;
	const day = statsDayOf(now());
	const stored = await store.scoreOn(domain, day);
	if (stored !== null) {
		return {
			mailed: await mailNewHigh(deps, day, stored),
			outcome: "already",
		};
	}
	if (!(await store.claimCheck(domain, day, new Date(now()), again))) {
		return { mailed: false, outcome: "already" };
	}
	const answer = await rate();
	if (answer.outcome !== "stored") {
		await store.endCheck(domain, day, answer.outcome);
		log(`no score for ${domain} on ${day}: ${answer.detail}`);
		return { mailed: false, outcome: answer.outcome };
	}
	const { score } = answer.rating;
	const added = await store.addScore(domain, day, answer.rating);
	await store.endCheck(domain, day, "stored");
	if (!added) {
		return { mailed: false, outcome: "already" };
	}
	log(`${domain} scores ${score} on ${day}`);
	return { mailed: await mailNewHigh(deps, day, score), outcome: "stored" };
}

/** One run with the settings of this server, or null while it is off. */
export async function checkDomainRating(
	source: EnvSource = process.env,
	options: { again?: boolean } = {}
): Promise<DomainRatingRun | null> {
	const config = domainRatingConfig(source);
	if (!config) {
		return null;
	}
	const { ratingStore } = await import("./store.ts");
	return await runDomainRating(
		{
			domain: config.domain,
			log: (line) => console.info(`[domain-rating] ${line}`),
			mail: config.mailOn
				? async (notice) => {
						const { sendTeamNotice } = await import("@updatenight/email");
						await sendTeamNotice(notice);
					}
				: null,
			now: Date.now,
			rate: () => fetchRating(config),
			siteUrl: serverSiteUrl(source),
			store: ratingStore,
		},
		options
	);
}
