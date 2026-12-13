/**
 * Volume caps (TARGETING section 6). Counted across all segments, first
 * emails and follow-ups together. The fixed ceilings hold whatever the
 * ramp step says; nothing in the admin view can raise them.
 */
import {
	OUTREACH_CEILINGS,
	RAMP_DAILY_CAPS,
	RAMP_STEP_DAYS,
	RAMP_STEP_MAX_BOUNCE_RATE,
	SEGMENT_DAY_SHARE,
	SEND_SPACING_MAX_MS,
	SEND_SPACING_MIN_MS,
} from "./config.ts";
import { daysBetween, sgtDayStart } from "./time.ts";
import type { Segment } from "./types.ts";

export interface SendCounts {
	/** Sent in the rolling 24 hours. */
	last24h: number;
	/** Sent in the rolling 30 days. */
	last30d: number;
	/** Sent this SGT day. */
	today: number;
	/** Sent this SGT day, per segment. */
	todayBySegment: Partial<Record<Segment, number>>;
	/** Sent this SGT calendar year. */
	year: number;
}

export type CapBlock =
	| "ceiling-24h"
	| "ceiling-30d"
	| "ceiling-year"
	| "daily-cap";

/** The per-weekday cap at a ramp step (0 is week 1). */
export function dailyCap(rampStep: number): number {
	const last = RAMP_DAILY_CAPS.length - 1;
	const step = Math.min(Math.max(Math.trunc(rampStep), 0), last);
	return RAMP_DAILY_CAPS[step] ?? RAMP_DAILY_CAPS[0];
}

/** Which cap stops one more send now, or null when one more fits. */
export function capBlock(
	counts: SendCounts,
	rampStep: number
): CapBlock | null {
	if (counts.last24h >= OUTREACH_CEILINGS.per24h) {
		return "ceiling-24h";
	}
	if (counts.last30d >= OUTREACH_CEILINGS.per30d) {
		return "ceiling-30d";
	}
	if (counts.year >= OUTREACH_CEILINGS.perYear) {
		return "ceiling-year";
	}
	if (counts.today >= dailyCap(rampStep)) {
		return "daily-cap";
	}
	return null;
}

/** The most one segment may send in a day: 60% of the day's cap. */
export function segmentDayLimit(rampStep: number): number {
	return Math.floor(dailyCap(rampStep) * SEGMENT_DAY_SHARE);
}

/** True when one more email of this segment stays within its share. */
export function segmentHasRoom(
	segment: Segment,
	counts: SendCounts,
	rampStep: number
): boolean {
	return (counts.todayBySegment[segment] ?? 0) < segmentDayLimit(rampStep);
}

export interface RampWeek {
	bounced: number;
	complaints: number;
	sent: number;
}

/**
 * The ramp step for today. A step lasts at least 7 days; the next one is
 * taken only when the past 7 days had sends, bounces under 1% and no
 * complaint. Otherwise sending stays at the current step. A week with no
 * sends (the holiday pause) never counts, so sending resumes at the step
 * reached before it.
 */
export function nextRampStep(input: {
	rampStep: number;
	rampStepSince: string;
	today: string;
	week: RampWeek;
}): number {
	const { rampStep, rampStepSince, today, week } = input;
	const last = RAMP_DAILY_CAPS.length - 1;
	if (rampStep >= last) {
		return last;
	}
	const days = daysBetween(sgtDayStart(rampStepSince), sgtDayStart(today));
	if (days < RAMP_STEP_DAYS || week.sent === 0 || week.complaints > 0) {
		return rampStep;
	}
	return week.bounced / week.sent < RAMP_STEP_MAX_BOUNCE_RATE
		? rampStep + 1
		: rampStep;
}

/** A random gap of 3 to 9 minutes before the next send. */
export function sendSpacingMs(random: () => number = Math.random): number {
	const span = SEND_SPACING_MAX_MS - SEND_SPACING_MIN_MS;
	return SEND_SPACING_MIN_MS + Math.floor(random() * span);
}

/**
 * The order a day's first emails would go in, oldest first, with no
 * segment above its 60% share and no more than the day's cap. The admin
 * view shows it so GTM can review the next send day's emails.
 */
export function planDay<T extends { segment: Segment }>(
	queued: readonly T[],
	rampStep: number
): T[] {
	const limit = segmentDayLimit(rampStep);
	const cap = dailyCap(rampStep);
	const perSegment = new Map<Segment, number>();
	const plan: T[] = [];
	for (const target of queued) {
		const used = perSegment.get(target.segment) ?? 0;
		if (plan.length < cap && used < limit) {
			plan.push(target);
			perSegment.set(target.segment, used + 1);
		}
	}
	return plan;
}
