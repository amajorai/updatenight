import type { MapPlace, WorldMapPlace } from "@updatenight/types/map-places";

/**
 * Where things go on the map of public/images/world-map.svg: longitude and
 * latitude as plain x and y, with the empty far north and south cut off.
 */

/** Where a person turns the map on, moves or leaves it: their Edit profile. */
export const EDIT_MAP_PLACE = "/portfolio?sheet=edit";

const NORTH = 84;
const SOUTH = -58;

/** The width of the map for a height of 1. */
export const MAP_RATIO = 1000 / 394;

/**
 * How near two markers may be, in percent of the map's width. On phones and
 * tablets the map is 880 px wide, which makes this 44 px, the room a finger
 * needs. In the 698 px column of a desktop it is 35 px, more than a marker.
 */
export const MARKER_GAP = 5;

/** How far markers stay from the sides, in percent, to be whole on the map. */
const SIDE_ROOM = MARKER_GAP / 2;

/** A point as percentages of the map's width and height. */
export function mapPoint({ lat, lng }: Pick<MapPlace, "lat" | "lng">) {
	const seen = Math.min(NORTH, Math.max(SOUTH, lat));
	return {
		left: ((lng + 180) / 360) * 100,
		top: ((NORTH - seen) / (NORTH - SOUTH)) * 100,
	};
}

/** Where a place's marker is drawn: its point, with the whole marker on the map. */
export function markerPoint(place: Pick<MapPlace, "lat" | "lng">) {
	const { left, top } = mapPoint(place);
	const inside = (at: number, room: number) =>
		Math.min(100 - room, Math.max(room, at));
	return {
		left: inside(left, SIDE_ROOM),
		top: inside(top, SIDE_ROOM * MAP_RATIO),
	};
}

/** How far apart two markers are drawn, in percent of the map's width. */
export function markerDistance(
	one: Pick<MapPlace, "lat" | "lng">,
	other: Pick<MapPlace, "lat" | "lng">
): number {
	const a = markerPoint(one);
	const b = markerPoint(other);
	return Math.hypot(a.left - b.left, (a.top - b.top) / MAP_RATIO);
}

/** "Osaka, Japan", or "Japan" for the whole country. */
export function placeLabel({ country, name }: MapPlace): string {
	return name === country ? country : `${name}, ${country}`;
}

/** Places that share one marker, the fullest first. */
export interface MapMarker {
	count: number;
	places: [WorldMapPlace, ...WorldMapPlace[]];
}

/**
 * One marker per place, except that a place too near a marker joins it. The
 * marker stays at its first and fullest place, as the API lists them.
 */
export function mapMarkers(places: readonly WorldMapPlace[]): MapMarker[] {
	const markers: MapMarker[] = [];
	for (const place of places) {
		const near = markers.find(
			({ places: [head] }) => markerDistance(head, place) < MARKER_GAP
		);
		if (near) {
			near.places.push(place);
			near.count += place.count;
		} else {
			markers.push({ count: place.count, places: [place] });
		}
	}
	return markers;
}

/** How many times more builders a part needs to win over the fullest marker. */
const CLEARLY_MORE = 1.25;

/**
 * Where a map wider than its box opens, so nobody meets an empty ocean: with
 * the fullest marker in the middle, or at a part with clearly more builders.
 * Only markers wholly in the box count. `shown` is how much of the map's width
 * the box shows; both are in percent, and the answer is the part's left side.
 */
export function openingLeft(
	markers: readonly MapMarker[],
	shown: number
): number {
	const drawn = markers
		.map(({ count, places: [head] }) => ({
			count,
			left: markerPoint(head).left,
		}))
		.sort((one, other) => other.count - one.count);
	// The room a marker at the rim has is exact, so rounding may not lose it.
	const reach = shown / 2 - SIDE_ROOM + 1e-6;
	let best = { builders: 0, start: 0 };
	for (const { left } of drawn) {
		const start = Math.max(0, Math.min(100 - shown, left - shown / 2));
		let builders = 0;
		for (const marker of drawn) {
			if (Math.abs(marker.left - start - shown / 2) <= reach) {
				builders += marker.count;
			}
		}
		if (builders > best.builders * CLEARLY_MORE) {
			best = { builders, start };
		}
	}
	return best.start;
}

/** "1 builder", "12 builders". */
export function builderCount(count: number): string {
	return `${count} ${count === 1 ? "builder" : "builders"}`;
}

/** What a marker is called: its place, and how many more it stands for. */
export function markerLabel({ places: [head, ...rest] }: MapMarker): string {
	const label = placeLabel(head);
	if (rest.length === 0) {
		return label;
	}
	return `${label} and ${rest.length} more ${rest.length === 1 ? "place" : "places"} nearby`;
}
