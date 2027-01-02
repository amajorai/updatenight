import {
	type LaunchDayPlaces,
	type LaunchLane,
	launchDayStart,
	type OwnLaunch,
} from "@updatenight/types/launches";
import { formatTime } from "@updatenight/ui/lib/time-zone";

/** "Fri 1 Jan 2027": a launch day is a UTC day and reads the same for all. */
export function launchDayLabel(day: string): string {
	const start = launchDayStart(day);
	return `${formatTime(start, "weekday", "UTC")} ${formatTime(start, "date", "UTC")}`;
}

function placesLabel(count: number, kind: string): string {
	return `${count} ${kind} ${count === 1 ? "place" : "places"} left`;
}

/** What a day offers now: a free place first, a paid one when sold. */
export function laneOf(
	places: LaunchDayPlaces,
	paid: boolean
): LaunchLane | null {
	if (places.freeLeft > 0) {
		return "free";
	}
	return paid && places.paidLeft > 0 ? "paid" : null;
}

/**
 * The chosen day. When it filled up meanwhile, the next day with a place, or
 * the first one when there is none after it.
 */
export function openDay(
	days: readonly LaunchDayPlaces[],
	chosen: string | undefined,
	paid: boolean
): LaunchDayPlaces | undefined {
	const open = days.filter((places) => laneOf(places, paid));
	return open.find((places) => places.day >= (chosen ?? "")) ?? open[0];
}

/** The text of one day in the list of days to choose from. */
export function dayOptionLabel(places: LaunchDayPlaces, paid: boolean): string {
	const lane = laneOf(places, paid);
	const day = launchDayLabel(places.day);
	if (lane === "free") {
		return `${day}, ${placesLabel(places.freeLeft, "free")}`;
	}
	return lane === "paid"
		? `${day}, ${placesLabel(places.paidLeft, "paid")}`
		: `${day}, full`;
}

/** The days a launch can move to: a place of its own kind, another day. */
export function moveDays(
	launch: OwnLaunch,
	days: readonly LaunchDayPlaces[]
): LaunchDayPlaces[] {
	return days.filter(
		(places) =>
			(launch.lane === "free" ? places.freeLeft : places.paidLeft) > 0 &&
			(launch.status === "unplaced" || places.day !== launch.day)
	);
}

/** Whether a launch keeps its project from another one. */
export function isOpenLaunch(launch: OwnLaunch, today: string): boolean {
	return (
		launch.status === "held" ||
		(launch.status === "scheduled" && launch.day >= today)
	);
}
