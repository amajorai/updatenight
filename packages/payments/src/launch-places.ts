/**
 * The places of a launch day. A place is a number of its day and lane, and
 * the unique index of the launches collection gives each number to one row
 * only, so requests that arrive together can never overbook a day.
 */
import type { LaunchRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { LAUNCH_PLACES, type LaunchLane } from "@updatenight/types/launches";

export type PlaceRefusal =
	/** Every place of that day and lane is taken. */
	| "full"
	/** The launch changed meanwhile, so nothing was written. */
	| "gone"
	/** The project has another open launch. */
	| "project_busy";

export type PlaceOutcome =
	| { launch: LaunchRecord; refused?: undefined }
	| { launch?: undefined; refused: PlaceRefusal };

/** Gives back the places of checkouts that were not paid in time. */
export async function releaseExpiredHolds(now: Date): Promise<void> {
	const { Launch } = await import("@updatenight/db");
	await Launch.updateMany(
		{ status: "held", holdExpiresAt: { $lt: now } },
		{
			$set: { status: "expired" },
			$unset: { place: 1, openFor: 1, holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
}

/** A launch whose day is over no longer keeps its project from a new one. */
export async function closePastLaunches(
	projectId: string,
	today: string
): Promise<void> {
	const { Launch } = await import("@updatenight/db");
	await Launch.updateMany(
		{ openFor: projectId, status: "scheduled", day: { $lt: today } },
		{ $unset: { openFor: 1 } }
	);
}

function isProjectConflict(error: unknown): boolean {
	const { keyPattern, message } = error as {
		keyPattern?: Record<string, unknown>;
		message?: string;
	};
	return keyPattern
		? "openFor" in keyPattern
		: (message ?? "").includes("openFor");
}

/**
 * Takes a free place of a day. `write` stores one row with the number it is
 * given, in a single write, and answers null when the row it wanted to
 * change is no longer as expected. A number that another request took first
 * is refused by the index, and the next one is tried.
 */
export async function claimPlace(
	day: string,
	lane: LaunchLane,
	write: (place: number) => Promise<LaunchRecord | null>
): Promise<PlaceOutcome> {
	const { Launch } = await import("@updatenight/db");
	const taken = await Launch.find({ day, lane, place: { $gte: 1 } })
		.select("place")
		.lean<{ place: number }[]>();
	const used = new Set(taken.map((row) => row.place));
	for (let place = 1; place <= LAUNCH_PLACES[lane]; place += 1) {
		if (used.has(place)) {
			continue;
		}
		try {
			const launch = await write(place);
			return launch ? { launch } : { refused: "gone" };
		} catch (error) {
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
			if (isProjectConflict(error)) {
				return { refused: "project_busy" };
			}
		}
	}
	return { refused: "full" };
}
