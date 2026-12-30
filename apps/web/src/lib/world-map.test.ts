import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	MAP_COUNTRIES,
	type WorldMapPlace,
} from "@updatenight/types/map-places";
import {
	MAP_RATIO,
	MARKER_GAP,
	mapMarkers,
	mapPoint,
	markerDistance,
	markerLabel,
	markerPoint,
	openingLeft,
	placeLabel,
} from "./world-map";

const VIEW_BOX = /viewBox="0 0 (\d+) (\d+)"/;

function place(
	id: string,
	lat: number,
	lng: number,
	more: Partial<WorldMapPlace> = {}
): WorldMapPlace {
	return { count: 1, country: id, id, lat, lng, name: id, people: [], ...more };
}

const berlin = place("Berlin", 52.5, 13.4, { count: 3, country: "Germany" });
const paris = place("Paris", 48.9, 2.3, { count: 2, country: "France" });
const singapore = place("Singapore", 1.4, 103.8);

describe("the world map", () => {
	it("draws the picture in its own shape, with its source noted", () => {
		const svg = readFileSync(
			join(import.meta.dir, "../../public/images/world-map.svg"),
			"utf8"
		);
		const [, width, height] = VIEW_BOX.exec(svg) ?? [];
		expect(Number(width) / Number(height)).toBe(MAP_RATIO);
		expect(svg).toContain("Natural Earth");
		expect(svg).toContain("public domain");
	});

	it("puts a point by its longitude and latitude, inside the map", () => {
		expect(mapPoint({ lat: 13, lng: 0 })).toEqual({ left: 50, top: 50 });
		expect(mapPoint({ lat: 90, lng: -180 })).toEqual({ left: 0, top: 0 });
		expect(mapPoint({ lat: -90, lng: 180 })).toEqual({ left: 100, top: 100 });
	});

	it("names a city with its country, and a country once", () => {
		expect(placeLabel(berlin)).toBe("Berlin, Germany");
		expect(placeLabel(singapore)).toBe("Singapore");
	});

	it("joins places too near to tap apart, and keeps the others apart", () => {
		const markers = mapMarkers([berlin, paris, singapore]);
		expect(markers).toEqual([
			{ count: 5, places: [berlin, paris] },
			{ count: 1, places: [singapore] },
		]);
		expect(markers.map(markerLabel)).toEqual([
			"Berlin, Germany and 1 more place nearby",
			"Singapore",
		]);
		expect(mapMarkers([])).toEqual([]);
	});

	it("keeps every two markers apart with builders everywhere", () => {
		const everywhere = MAP_COUNTRIES.flatMap(({ cities, ...country }) => [
			country,
			...cities,
		]).map((one) => ({ ...one, count: 1, people: [] }));
		const markers = mapMarkers(everywhere);
		const heads = markers.map(({ places: [head] }) => head);
		const tooNear = heads.flatMap((one, at) =>
			heads
				.slice(at + 1)
				.filter((other) => markerDistance(one, other) < MARKER_GAP)
				.map((other) => `${one.id} ${other.id}`)
		);
		expect(tooNear).toEqual([]);
		expect(markers.reduce((sum, { count }) => sum + count, 0)).toBe(
			everywhere.length
		);
	});

	it("keeps a marker at the rim whole", () => {
		const { left, top } = markerPoint({ lat: 90, lng: 180 });
		expect(left).toBe(97.5);
		expect(top).toBeCloseTo(6.345, 2);
	});

	it("opens a map wider than the screen where most builders are", () => {
		const osaka = place("Osaka", 34.7, 135.5);
		const lima = place("Lima", -12, -77);
		// All in Japan: Japan is in the middle, or as near as the rim allows.
		expect(openingLeft(mapMarkers([osaka]), 20)).toBeCloseTo(77.6, 1);
		expect(openingLeft(mapMarkers([osaka]), 40)).toBe(60);
		// Berlin and Paris have five builders, Osaka and Lima one each.
		const start = openingLeft(mapMarkers([berlin, paris, osaka, lima]), 40);
		expect(start).toBeCloseTo(33.7, 1);
		// Nobody yet, and a map that fits.
		expect(openingLeft([], 40)).toBe(0);
		expect(openingLeft(mapMarkers([osaka]), 100)).toBe(0);
	});

	it("opens a map with a crowd on the whole crowd, not on its edge", () => {
		const crowd = place("Singapore", 1.4, 103.8, { count: 35 });
		const europe = place("Berlin", 52.5, 13.4, { count: 7 });
		const markers = mapMarkers([
			crowd,
			europe,
			place("New York", 40.7, -74),
			place("Japan", 36, 138, { count: 2 }),
			place("Kenya", 0.2, 37.9),
		]);
		const { left } = markerPoint(crowd);
		// Around Kenya, Singapore would be cut off by the side of a phone.
		expect(openingLeft(markers, 39.5)).toBeCloseTo(left - 39.5 / 2, 5);
		// A little wider it is whole there, but a few more builders are not
		// worth a crowd at the side.
		expect(openingLeft(markers, 45)).toBeCloseTo(55, 5);
		// Two crowds together win over one in the middle.
		const both = mapMarkers([crowd, { ...europe, count: 30 }]);
		const start = openingLeft(both, 60);
		for (const one of [crowd, europe]) {
			expect(markerPoint(one).left - start).toBeGreaterThan(2.4);
			expect(start + 60 - markerPoint(one).left).toBeGreaterThan(2.4);
		}
	});
});
