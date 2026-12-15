import { expect, test } from "bun:test";
import { polarServer } from "./polar";

test("POLAR_SANDBOX picks the Polar server whatever NODE_ENV says", () => {
	for (const NODE_ENV of ["production", "development", "test", undefined]) {
		expect(polarServer({ NODE_ENV, POLAR_SANDBOX: "true" })).toBe("sandbox");
		expect(polarServer({ NODE_ENV, POLAR_SANDBOX: "false" })).toBe(
			"production"
		);
	}
});

test("production keeps live Polar with the settings it has today", () => {
	// Production runs with NODE_ENV production and POLAR_SANDBOX false.
	expect(polarServer({ NODE_ENV: "production", POLAR_SANDBOX: "false" })).toBe(
		"production"
	);
	// A production server that has no POLAR_SANDBOX also stays on live Polar.
	expect(polarServer({ NODE_ENV: "production" })).toBe("production");
});

test("without a valid POLAR_SANDBOX only production reaches live Polar", () => {
	for (const POLAR_SANDBOX of [undefined, "", "TRUE", "1", "yes", " true"]) {
		expect(polarServer({ NODE_ENV: "production", POLAR_SANDBOX })).toBe(
			"production"
		);
		for (const NODE_ENV of ["development", "test", undefined, "PRODUCTION"]) {
			expect(polarServer({ NODE_ENV, POLAR_SANDBOX })).toBe("sandbox");
		}
	}
});
