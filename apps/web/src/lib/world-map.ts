import type { MapPlace, WorldMapPlace } from "@updatenight/types/map-places";

/**
 * Where things go on the map of public/images/world-map.svg: longitude and
 * latitude as plain x and y, with the empty far north and south cut off.
 */

const NORTH = 84;
const SOUTH = -58;

/** The width of the map for a height of 1. */
export const MAP_RATIO = 1000 / 394;

/**
 * How near two markers may be, in degrees. At the map's smallest width
 * (704 px) this is 29 px, a little more than a marker, so none overlap.
 */
const MARKER_GAP = 15;

/** A point as percentages of the map's width and height. */
export function mapPoint({ lat, lng }: Pick<MapPlace, "lat" | "lng">) {
	const seen = Math.min(NORTH, Math.max(SOUTH, lat));
	return {
		left: ((lng + 180) / 360) * 100,
		top: ((NORTH - seen) / (NORTH - SOUTH)) * 100,
	};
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
			({ places: [head] }) =>
				Math.hypot(head.lat - place.lat, head.lng - place.lng) < MARKER_GAP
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
