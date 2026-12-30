import { describe, expect, it } from "bun:test";
import { eventPlaceFacts } from "./event-place";

describe("eventPlaceFacts", () => {
	it("shows the platform or room of an online event", () => {
		expect(eventPlaceFacts({ location: "Discord", mode: "online" })).toEqual([
			["Format", "Online"],
			["Location", "Discord"],
		]);
	});

	it("says only Online when the host gave no details", () => {
		expect(eventPlaceFacts({ location: "", mode: "online" })).toEqual([
			["Format", "Online"],
		]);
	});

	it("shows the place of an event in person", () => {
		expect(
			eventPlaceFacts({ location: "Singapore", mode: "in-person" })
		).toEqual([["Format", "Singapore"]]);
	});
});
