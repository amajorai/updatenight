import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { WorldMapPlace } from "@updatenight/types/map-places";
import {
	MAP_RATIO,
	mapMarkers,
	mapPoint,
	markerLabel,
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
});
