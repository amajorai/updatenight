import { describe, expect, it } from "bun:test";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const runIsolatedFixture = promisify(execFile);
const fixturePath = fileURLToPath(
	new URL("../../test-fixtures/admin-mutations-route-check.ts", import.meta.url)
);

describe("admin API mutation workflows", () => {
	it("verifies stateful handlers in an isolated API process", async () => {
		const { stdout, stderr } = await runIsolatedFixture(
			process.execPath,
			["test", fixturePath],
			{ encoding: "utf8" }
		);
		expect(`${String(stdout)}${String(stderr)}`).toContain("11 pass");
	}, 15_000);
});
