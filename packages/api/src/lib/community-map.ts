import {
	mapPlaceOf,
	type WorldMapPlace,
	type WorldMapResult,
} from "@updatenight/types/map-places";

/** How many people of one place the answer names; `count` has them all. */
export const PEOPLE_PER_PLACE = 30;

export interface MapBuilder {
	displayName: string;
	handle: string;
	mapPlace: string;
}

/**
 * Builders grouped by the place they picked, the fullest place first. The
 * point is the place's own; nothing else about where a person is goes out.
 * A place that is not in the list is left out.
 */
export function groupByPlace(builders: readonly MapBuilder[]): WorldMapResult {
	const places = new Map<string, WorldMapPlace>();
	let total = 0;
	for (const { displayName, handle, mapPlace } of builders) {
		const known = mapPlaceOf(mapPlace);
		if (!known) {
			continue;
		}
		const place = places.get(known.id) ?? { ...known, count: 0, people: [] };
		place.count += 1;
		total += 1;
		if (place.people.length < PEOPLE_PER_PLACE) {
			place.people.push({ handle, name: displayName });
		}
		places.set(known.id, place);
	}
	return {
		places: [...places.values()].toSorted(
			(a, b) => b.count - a.count || a.name.localeCompare(b.name, "en")
		),
		total,
	};
}
