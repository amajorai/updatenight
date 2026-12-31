import { describe, expect, it } from "bun:test";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const runIsolatedFixture = promisify(execFile);
// The route checks are split over seven files that share one set of module
// mocks, so they run together in a single isolated process.
const fixturePaths = [
	"admin-mutations-route-check.ts",
	"admin-mutations-route-check.account-removal.ts",
	"admin-mutations-route-check.imports.ts",
	"admin-mutations-route-check.moderation.ts",
	"admin-mutations-route-check.older-tab.ts",
	"admin-mutations-route-check.operations.ts",
	"admin-mutations-route-check.outlets.ts",
].map((name) =>
	fileURLToPath(new URL(`../../test-fixtures/${name}`, import.meta.url))
);

describe("admin API mutation workflows", () => {
	it("verifies stateful handlers in an isolated API process", async () => {
		const { stdout, stderr } = await runIsolatedFixture(
			process.execPath,
			["test", ...fixturePaths],
			{ encoding: "utf8" }
		);
		expect(`${String(stdout)}${String(stderr)}`).toContain("51 pass");
	}, 15_000);
});
