import { describe, expect, it } from "bun:test";
import { MAP_COUNTRIES, mapPlaceOf } from "./map-places.ts";

const ID = /^[a-z]{2}(?:-[a-z0-9]+)*$/;

const all = MAP_COUNTRIES.flatMap((country) => [country, ...country.cities]);

describe("the places of the world map", () => {
	it("gives every place its own id, a name and a point on the globe", () => {
		expect(MAP_COUNTRIES.length).toBeGreaterThan(200);
		expect(new Set(all.map((place) => place.id)).size).toBe(all.length);
		for (const place of all) {
			expect(place.id).toMatch(ID);
			expect(place.name).not.toBe("");
			expect(Math.abs(place.lat)).toBeLessThanOrEqual(90);
			expect(Math.abs(place.lng)).toBeLessThanOrEqual(180);
		}
	});

	it("keeps every point coarse, to a tenth of a degree", () => {
		for (const { lat, lng } of all) {
			expect(Number(lat.toFixed(1))).toBe(lat);
			expect(Number(lng.toFixed(1))).toBe(lng);
		}
	});

	it("finds a country and a city by id, and nothing else", () => {
		expect(mapPlaceOf("sg")).toMatchObject({
			country: "Singapore",
			name: "Singapore",
		});
		expect(mapPlaceOf("br-sao-paulo")).toEqual({
			country: "Brazil",
			id: "br-sao-paulo",
			lat: -23.6,
			lng: -46.6,
			name: "São Paulo",
		});
		expect(mapPlaceOf("")).toBeUndefined();
		expect(mapPlaceOf("Singapore")).toBeUndefined();
	});
});
