import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deviceClientName, isDeviceClient } from "./device-clients";

const REPO_ROOT = join(import.meta.dir, "..", "..", "..");

// Every app that starts a device sign-in, with the file that holds the client
// id it sends. The server refuses an id that is not in device-clients.ts, so
// an app missing from that list cannot sign in.
const APPS: { file: string; id: RegExp }[] = [
	{ file: "apps/cli/src/auth.ts", id: /CLIENT_ID = "([^"]+)"/ },
	{ file: "apps/extension/lib/auth.ts", id: /CLIENT_ID = "([^"]+)"/ },
	{ file: "apps/mcp/src/auth.rs", id: /CLIENT_ID: &str = "([^"]+)"/ },
];

function clientIdOf(app: { file: string; id: RegExp }): string {
	const source = readFileSync(join(REPO_ROOT, app.file), "utf8");
	const id = app.id.exec(source)?.[1];
	if (!id) {
		throw new Error(`${app.file} declares no CLIENT_ID`);
	}
	return id;
}

describe("device clients", () => {
	for (const app of APPS) {
		test(`the client id of ${app.file} may start a device sign-in and has a name`, () => {
			const id = clientIdOf(app);
			expect(isDeviceClient(id)).toBe(true);
			expect(deviceClientName(id)).toBeTruthy();
		});
	}

	test("the three apps send three different ids", () => {
		expect(new Set(APPS.map(clientIdOf)).size).toBe(APPS.length);
	});

	test("any other id is refused and has no name", () => {
		for (const other of [
			"",
			"updatenight",
			"Updatenight-mcp",
			"updatenight-mcp ",
			"attacker-app",
			undefined,
			42,
		]) {
			expect(isDeviceClient(other)).toBe(false);
			expect(deviceClientName(other)).toBeUndefined();
		}
	});
});
