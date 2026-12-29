/** How the day's check of the domain rating ended. */
export const DOMAIN_RATING_OUTCOMES = [
	"stored",
	"no_score",
	"key_refused",
	"address_refused",
	"rate_limited",
	"failed",
] as const;
export type DomainRatingOutcome = (typeof DOMAIN_RATING_OUTCOMES)[number];

/** The score of one day, YYYY-MM-DD in Singapore time. */
export interface DomainRatingPoint {
	day: string;
	score: number;
}

/** What GET /api/admin/domain-rating answers. */
export interface DomainRatingOverview {
	/** False while the server has no key: no check runs. */
	configured: boolean;
	/** The newest stored score; `asOf` is the day the source measured it. */
	current: (DomainRatingPoint & { asOf: string | null }) | null;
	/** Null when the site address is not a public domain. */
	domain: string | null;
	/** The highest score ever stored, on the first day it was reached. */
	high: DomainRatingPoint | null;
	/** Oldest first. A day without a score is left out. */
	history: DomainRatingPoint[];
	/** The newest check that ended, whether it gave a score or not. */
	lastCheck: { day: string; outcome: DomainRatingOutcome } | null;
	/** Whether a new high is emailed to the team. */
	mailOn: boolean;
	/** The top of the source's scale. */
	scale: number;
	source: { name: string; url: string };
}
