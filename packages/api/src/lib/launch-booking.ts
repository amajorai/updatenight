import { randomUUID } from "node:crypto";
import type { LaunchRecord, ShowcaseProjectRecord } from "@updatenight/db";
import {
	claimPlace,
	closePastLaunches,
	type PlaceOutcome,
	releaseExpiredHolds,
} from "@updatenight/payments/launch-places";
import {
	addLaunchDays,
	LAUNCH_DAYS_AHEAD,
	LAUNCH_HOLD_MINUTES,
	launchDayOf,
} from "@updatenight/types/launches";
import { publicProfileOf } from "../routes/community-visibility.ts";

// The writes of the launchpad. Every place is taken and given back in one
// write of one row, so a request that stops half way leaves nothing behind.

export interface Refusal {
	error: string;
	reason: string;
	status: 404 | 409;
}

type Booked =
	| { launch: LaunchRecord; refused?: undefined }
	| { launch?: undefined; refused: Refusal };

const REFUSALS = {
	busy: {
		error:
			"This project already has an open launch. Move or cancel that one first.",
		reason: "project_busy",
		status: 409,
	},
	changed: {
		error: "This launch just changed. Reload the page and try again.",
		reason: "changed",
		status: 409,
	},
	day: {
		error: `Choose a day between today and ${LAUNCH_DAYS_AHEAD} days from now.`,
		reason: "bad_day",
		status: 409,
	},
	freeFull: {
		error: "The free places of this day are taken. Choose another day.",
		reason: "full",
		status: 409,
	},
	fixed: {
		error: "This launch can no longer be moved.",
		reason: "fixed",
		status: 409,
	},
	hidden: {
		error: "Make your profile public before you schedule a launch.",
		reason: "hidden_profile",
		status: 409,
	},
	noProject: {
		error: "Project not found.",
		reason: "not_found",
		status: 404,
	},
	over: {
		error: "This launch is over and stays in the list.",
		reason: "over",
		status: 409,
	},
	paid: {
		error: "This launch is paid for now. Reload the page before you cancel it.",
		reason: "paid",
		status: 409,
	},
	paidFull: {
		error: "The paid places of this day are taken. Choose another day.",
		reason: "full",
		status: 409,
	},
} as const satisfies Record<string, Refusal>;

function placed(outcome: PlaceOutcome, lane: "free" | "paid"): Booked {
	if (outcome.launch) {
		return { launch: outcome.launch };
	}
	if (outcome.refused === "project_busy") {
		return { refused: REFUSALS.busy };
	}
	if (outcome.refused === "gone") {
		return { refused: REFUSALS.changed };
	}
	return { refused: lane === "free" ? REFUSALS.freeFull : REFUSALS.paidFull };
}

/** Whether a day can be chosen now. */
function isOpenDay(day: string, today: string): boolean {
	return day >= today && day <= addLaunchDays(today, LAUNCH_DAYS_AHEAD);
}

/** Why this person cannot launch this project on this day, if so. */
async function refusalOf(
	ownerId: string,
	projectId: string,
	day: string,
	today: string
): Promise<Refusal | null> {
	const { ShowcaseProject } = await import("@updatenight/db");
	const project = await ShowcaseProject.findOne({
		_id: projectId,
		ownerId,
		status: "published",
	})
		.select("_id")
		.lean<Pick<ShowcaseProjectRecord, "_id"> | null>();
	if (!project) {
		return REFUSALS.noProject;
	}
	if (!(await publicProfileOf(ownerId))) {
		return REFUSALS.hidden;
	}
	return isOpenDay(day, today) ? null : REFUSALS.day;
}

async function openLaunchOf(projectId: string): Promise<LaunchRecord | null> {
	const { Launch } = await import("@updatenight/db");
	return Launch.findOne({ openFor: projectId }).lean<LaunchRecord | null>();
}

/** Takes a free place. The same request sent again answers the same launch. */
export async function bookFree(
	ownerId: string,
	projectId: string,
	day: string,
	now: Date
): Promise<Booked> {
	const today = launchDayOf(now);
	const refused = await refusalOf(ownerId, projectId, day, today);
	if (refused) {
		return { refused };
	}
	await releaseExpiredHolds(now);
	await closePastLaunches(projectId, today);
	const { Launch } = await import("@updatenight/db");
	const outcome = await claimPlace(
		day,
		"free",
		async (place) =>
			(
				await Launch.create({
					projectId,
					ownerId,
					day,
					lane: "free",
					place,
					openFor: projectId,
					status: "scheduled",
				})
			).toObject() as LaunchRecord
	);
	if (outcome.launch) {
		return { launch: outcome.launch };
	}
	// Also when the day is full: the last place may be this project's own.
	const open = await openLaunchOf(projectId);
	if (open?.status === "scheduled" && open.day === day) {
		return { launch: open };
	}
	return open ? { refused: REFUSALS.busy } : placed(outcome, "free");
}

/**
 * Keeps a paid place while its checkout is open. The same project and day
 * asked again get the held launch back, with the checkout it already has.
 */
export async function holdPaid(
	ownerId: string,
	projectId: string,
	day: string,
	now: Date
): Promise<Booked> {
	const today = launchDayOf(now);
	const refused = await refusalOf(ownerId, projectId, day, today);
	if (refused) {
		return { refused };
	}
	await releaseExpiredHolds(now);
	await closePastLaunches(projectId, today);
	const open = await openLaunchOf(projectId);
	if (open) {
		return open.status === "held" && open.day === day && open.checkoutUrl
			? { launch: open }
			: { refused: REFUSALS.busy };
	}
	const { Launch } = await import("@updatenight/db");
	const outcome = await claimPlace(
		day,
		"paid",
		async (place) =>
			(
				await Launch.create({
					projectId,
					ownerId,
					day,
					lane: "paid",
					place,
					openFor: projectId,
					status: "held",
					checkoutKey: randomUUID(),
					holdExpiresAt: new Date(now.getTime() + LAUNCH_HOLD_MINUTES * 60_000),
				})
			).toObject() as LaunchRecord
	);
	return placed(outcome, "paid");
}

/** Remembers where the payment is finished, for as long as it is held. */
export async function keepCheckoutUrl(
	launch: LaunchRecord,
	checkoutUrl: string
): Promise<void> {
	const { Launch } = await import("@updatenight/db");
	await Launch.updateOne(
		{ _id: launch._id, status: "held" },
		{ $set: { checkoutUrl } }
	);
}

/** Gives the place back when no checkout could be started. */
export async function dropHold(launch: LaunchRecord): Promise<void> {
	const { Launch } = await import("@updatenight/db");
	await Launch.updateOne(
		{ _id: launch._id, status: "held" },
		{
			$set: { status: "expired" },
			$unset: { place: 1, openFor: 1, holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
}

/**
 * Moves a launch to another day, on a place of the same kind. The old place
 * is free again in the same write, and is kept when the new day is full.
 */
export async function moveLaunch(
	launch: LaunchRecord,
	day: string,
	now: Date
): Promise<Booked> {
	const today = launchDayOf(now);
	const scheduled = launch.status === "scheduled";
	if (scheduled && launch.day === day) {
		return { launch };
	}
	if (!(launch.status === "unplaced" || (scheduled && launch.day > today))) {
		return { refused: REFUSALS.fixed };
	}
	const refused = await refusalOf(launch.ownerId, launch.projectId, day, today);
	if (refused) {
		return { refused };
	}
	await releaseExpiredHolds(now);
	await closePastLaunches(launch.projectId, today);
	const { Launch } = await import("@updatenight/db");
	const outcome = await claimPlace(
		day,
		launch.lane,
		async (place) =>
			await Launch.findOneAndUpdate(
				{ _id: launch._id, status: launch.status, day: launch.day },
				{
					$set: { day, place, openFor: launch.projectId, status: "scheduled" },
				},
				{ new: true }
			).lean<LaunchRecord | null>()
	);
	return placed(outcome, launch.lane);
}

/**
 * Takes a launch back, or says why not. A paid place is given up only when the
 * person was told that it is paid (`paidKnown`): a page that still shows
 * "waiting for payment" must not throw away what was bought meanwhile.
 */
export async function cancelLaunch(
	launch: LaunchRecord,
	paidKnown: boolean,
	now: Date
): Promise<Refusal | null> {
	if (launch.status === "canceled" || launch.status === "expired") {
		return null;
	}
	if (launch.status === "scheduled" && launch.day < launchDayOf(now)) {
		return REFUSALS.over;
	}
	if (launch.polarOrderId && !paidKnown) {
		return REFUSALS.paid;
	}
	const { Launch } = await import("@updatenight/db");
	const result = await Launch.updateOne(
		// As it was read: a payment that lands right now wins.
		{ _id: launch._id, status: launch.status, day: launch.day },
		{
			$set: { status: "canceled" },
			$unset: { place: 1, openFor: 1, holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
	return result.matchedCount > 0 ? null : REFUSALS.changed;
}
