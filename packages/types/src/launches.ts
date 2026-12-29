import type { ShowcaseProject } from "./community.ts";

/**
 * The rules of the launchpad in one place: how many projects launch on a
 * day, how far ahead a day can be chosen and how long a place waits for its
 * payment. A launch day is a UTC day, written "2026-12-31".
 */

/** The free places of a day. */
export const FREE_LAUNCH_PLACES = 10;
/** The paid places of a day, on top of the free ones. */
export const PAID_LAUNCH_PLACES = 3;
/** The last day that can be chosen, counted from today. */
export const LAUNCH_DAYS_AHEAD = 60;
/** How many days the launch page looks ahead. */
export const LAUNCH_UPCOMING_DAYS = 14;
/** How many past launch days one page shows. */
export const LAUNCH_PAST_DAYS = 7;
/** A paid place is kept this long for a checkout that is not paid yet. */
export const LAUNCH_HOLD_MINUTES = 30;

export const LAUNCH_LANES = ["free", "paid"] as const;
export type LaunchLane = (typeof LAUNCH_LANES)[number];

export const LAUNCH_PLACES: Record<LaunchLane, number> = {
	free: FREE_LAUNCH_PLACES,
	paid: PAID_LAUNCH_PLACES,
};

/**
 * - held: a paid place that waits for its payment
 * - scheduled: launches, or launched, on its day
 * - unplaced: paid, but its day was gone or full; the owner picks another
 * - canceled: taken back by the owner, or its payment was refunded
 * - expired: the checkout was not paid in time
 */
export const LAUNCH_STATUSES = [
	"held",
	"scheduled",
	"unplaced",
	"canceled",
	"expired",
] as const;
export type LaunchStatus = (typeof LAUNCH_STATUSES)[number];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** The UTC day of a moment. */
export function launchDayOf(date: Date): string {
	return date.toISOString().slice(0, 10);
}

/** The moment a launch day starts, as an ISO date. */
export function launchDayStart(day: string): string {
	return `${day}T00:00:00.000Z`;
}

/** The day `days` after (or, below zero, before) a day. */
export function addLaunchDays(day: string, days: number): string {
	return launchDayOf(
		new Date(new Date(launchDayStart(day)).getTime() + days * DAY_MS)
	);
}

/** Whether a text is a real day of the calendar ("2026-02-30" is not). */
export function isLaunchDay(value: string): boolean {
	if (!DAY_RE.test(value)) {
		return false;
	}
	const time = Date.parse(launchDayStart(value));
	return !Number.isNaN(time) && launchDayOf(new Date(time)) === value;
}

/** One project on its launch day, as everybody sees it. */
export interface LaunchItem {
	day: string;
	id: string;
	likeCount: number;
	liked: boolean;
	project: ShowcaseProject;
}

export interface LaunchDayGroup {
	day: string;
	launches: LaunchItem[];
}

export interface LaunchesResult {
	/** The launches of today, most votes first. */
	launches: LaunchItem[];
	/** The `before` of the next page of past days, or null at the end. */
	older: string | null;
	past: LaunchDayGroup[];
	today: string;
	upcoming: LaunchDayGroup[];
}

export interface LaunchDayPlaces {
	day: string;
	freeLeft: number;
	paidLeft: number;
}

export interface LaunchDaysResult {
	days: LaunchDayPlaces[];
	/** Whether a place can be bought at all. */
	paid: boolean;
	today: string;
}

/** A launch as its owner sees it. */
export interface OwnLaunch {
	canCancel: boolean;
	canMove: boolean;
	/** Where to finish the payment, while the place is held. */
	checkoutUrl?: string;
	day: string;
	holdExpiresAt?: string;
	id: string;
	lane: LaunchLane;
	projectId: string;
	projectTitle: string;
	status: LaunchStatus;
}

export interface OwnLaunchesResult {
	launches: OwnLaunch[];
}
