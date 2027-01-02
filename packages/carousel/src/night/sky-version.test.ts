import { describe, expect, it } from "bun:test";
import { SKIES } from "./sky-pictures";
import { SKY_COUNT, skyVersion } from "./sky-version";

describe("skyVersion", () => {
	it("has a picture for each version", () => {
		expect(SKIES).toHaveLength(SKY_COUNT);
	});

	it("is the same for the same page, and one that exists", () => {
		for (const seed of ["/tools/bun", "深度求索", "", 0, 2970, -3]) {
			const version = skyVersion(seed);
			expect(skyVersion(seed)).toBe(version);
			expect(SKIES[version]).toBeString();
		}
	});

	it("uses every sky, and gives neighbours in a row another one", () => {
		const used = new Set(
			Array.from({ length: 200 }, (_, nr) => skyVersion(`tool-${nr}`))
		);
		expect(used.size).toBe(SKY_COUNT);
		for (let nr = 0; nr < 20; nr++) {
			expect(skyVersion(nr)).not.toBe(skyVersion(nr + 1));
		}
	});
});
