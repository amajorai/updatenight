import { describe, expect, it } from "bun:test";
import { ownImageKey } from "./own-image-key.ts";

const CDN = "https://cdn.example.test";

describe("the storage key of an own picture", () => {
	it("is the path below the folder of its owner", () => {
		expect(ownImageKey(`${CDN}/avatars/u1/a.png`, CDN, "avatars/u1")).toBe(
			"avatars/u1/a.png"
		);
	});

	it("is null for anything else", () => {
		for (const url of [
			null,
			undefined,
			"",
			"https://other.example.test/avatars/u1/a.png",
			`${CDN}/avatars/u2/a.png`,
			// The folder of u1 is not the start of the folder of u10.
			`${CDN}/avatars/u10/a.png`,
			`${CDN}.evil.test/avatars/u1/a.png`,
		]) {
			expect(ownImageKey(url, CDN, "avatars/u1")).toBeNull();
		}
	});
});
