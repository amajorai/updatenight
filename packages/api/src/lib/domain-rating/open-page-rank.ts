import type { DomainRatingOutcome } from "@updatenight/types/domain-rating";
import { z } from "zod";
import { DOMAIN_RATING_SCALE } from "./config.ts";

/**
 * One look-up at Open Page Rank (https://keywordseverywhere.com/openpagerank).
 * Every way it can go is an answer, never a throw, and only a real score is
 * a score: anything that does not read as one is "failed".
 */
export const OPEN_PAGE_RANK_ENDPOINT =
	"https://openpagerank.keywordseverywhere.com/v1/domains/bulk";
export const OPEN_PAGE_RANK_TIMEOUT_MS = 15_000;

export interface Rating {
	asOf: string | null;
	rank: number | null;
	referringDomains: number | null;
	score: number;
}

export type RatingAnswer =
	| { outcome: "stored"; rating: Rating }
	| {
			/** For the log; never holds the key. */
			detail: string;
			outcome: Exclude<DomainRatingOutcome, "stored">;
	  };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const answerSchema = z.object({
	as_of: z.string().regex(DAY).nullish(),
	results: z.array(
		z.object({
			domain: z.string(),
			found: z.boolean(),
			open_page_rank: z.number().min(0).max(DOMAIN_RATING_SCALE).nullable(),
			rank: z.number().int().positive().nullish(),
			referring_domains: z.number().int().min(0).nullish(),
		})
	),
});

const errorSchema = z.object({ error: z.object({ type: z.string() }) });

/** Reads the body of a 200 answer for `domain`. */
export function parseRating(body: unknown, domain: string): RatingAnswer {
	const parsed = answerSchema.safeParse(body);
	if (!parsed.success) {
		return { detail: "the answer has another shape", outcome: "failed" };
	}
	const row = parsed.data.results.find((result) => result.domain === domain);
	if (!row) {
		return { detail: "the answer is not about our domain", outcome: "failed" };
	}
	if (!row.found || row.open_page_rank === null) {
		return { detail: "the source has no score yet", outcome: "no_score" };
	}
	return {
		outcome: "stored",
		rating: {
			asOf: parsed.data.as_of ?? null,
			rank: row.rank ?? null,
			referringDomains: row.referring_domains ?? null,
			score: row.open_page_rank,
		},
	};
}

/** Reads an answer that is not a success. */
export function parseRefusal(status: number, body: unknown): RatingAnswer {
	const parsed = errorSchema.safeParse(body);
	const type = parsed.success ? parsed.data.error.type : null;
	if (status === 403 && type === "address_error") {
		return {
			detail: "the key is set to another IP address",
			outcome: "address_refused",
		};
	}
	if (status === 401 || status === 403) {
		return {
			detail: `the key was refused (${status})`,
			outcome: "key_refused",
		};
	}
	if (status === 429) {
		return {
			detail:
				type === "quota_error"
					? "the monthly limit is reached"
					: "too many requests",
			outcome: "rate_limited",
		};
	}
	return { detail: `the source answered ${status}`, outcome: "failed" };
}

async function jsonOf(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return null;
	}
}

export type RatingFetch = (url: string, init: RequestInit) => Promise<Response>;

export async function fetchRating(
	{ apiKey, domain }: { apiKey: string; domain: string },
	doFetch: RatingFetch = (url, init) => fetch(url, init),
	timeoutMs = OPEN_PAGE_RANK_TIMEOUT_MS
): Promise<RatingAnswer> {
	try {
		const response = await doFetch(OPEN_PAGE_RANK_ENDPOINT, {
			body: JSON.stringify({ domains: [domain], include_history: false }),
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			method: "POST",
			// The key goes to this address only.
			redirect: "error",
			signal: AbortSignal.timeout(timeoutMs),
		});
		const body = await jsonOf(response);
		return response.ok
			? parseRating(body, domain)
			: parseRefusal(response.status, body);
	} catch (error) {
		const timedOut = error instanceof Error && error.name === "TimeoutError";
		return {
			detail: timedOut
				? "the source did not answer in time"
				: "the source could not be reached",
			outcome: "failed",
		};
	}
}
