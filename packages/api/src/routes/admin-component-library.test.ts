import { describe, expect, it } from "bun:test";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const runIsolatedFixture = promisify(execFile);

const routeFixturePath = fileURLToPath(
	new URL(
		"../../test-fixtures/admin-component-library-route-check.mjs",
		import.meta.url
	)
);

describe("admin component-library route integration", () => {
	it("queues valid imports and blocks publishing entries without previews", async () => {
		const { stdout } = await runIsolatedFixture(
			process.execPath,
			[routeFixturePath],
			{ encoding: "utf8" }
		);
		expect(String(stdout)).toContain("route integration passed");
	}, 15_000);
});
