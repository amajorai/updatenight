/**
 * The daily cap (ramp-up) and the automatic bounce and complaint stop.
 */
import { DAY_MS, type DealInviteConfig } from "./config.ts";
import type { CampaignSendStats } from "./store.ts";

/** Midnight UTC of the day that holds `at`. */
export function utcDayStart(at: Date): Date {
	return new Date(Math.floor(at.getTime() / DAY_MS) * DAY_MS);
}

/**
 * The cap of the UTC day that holds `now`. The ramp days start on the UTC
 * day of the campaign's first email; a campaign that sent nothing yet is on
 * its first day.
 */
export function dailyCap(
	config: DealInviteConfig,
	firstEmailAt: Date | null,
	now: Date
): number {
	if (!firstEmailAt) {
		return config.rampDailyCap;
	}
	const days =
		(utcDayStart(now).getTime() - utcDayStart(firstEmailAt).getTime()) /
		DAY_MS;
	return days < config.rampDays ? config.rampDailyCap : config.fullDailyCap;
}

/** What may still go out today: the cap less what went out already. */
export function remainingToday(cap: number, sentToday: number): number {
	return Math.max(0, cap - sentToday);
}

function percent(rate: number): string {
	return `${Number((rate * 100).toFixed(2))}%`;
}

/**
 * Why a campaign must stop sending, or null. Judged only once the campaign
 * has at least stopMinSample delivered emails; a rate must pass its limit
 * (be above it), reaching it exactly is allowed.
 */
export function stopReason(
	config: DealInviteConfig,
	stats: CampaignSendStats
): string | null {
	if (stats.sent < config.stopMinSample) {
		return null;
	}
	const bounceRate = stats.bounced / stats.sent;
	if (bounceRate > config.bounceStopRate) {
		return `bounce rate ${percent(bounceRate)} (${stats.bounced} of ${stats.sent}) passed ${percent(config.bounceStopRate)}`;
	}
	const complaintRate = stats.complained / stats.sent;
	if (complaintRate > config.complaintStopRate) {
		return `complaint rate ${percent(complaintRate)} (${stats.complained} of ${stats.sent}) passed ${percent(config.complaintStopRate)}`;
	}
	return null;
}
