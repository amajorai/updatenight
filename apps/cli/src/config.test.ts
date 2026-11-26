import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConfigStore, getConfigPath, parseConfig } from "./config.ts";

const withTempConfig = async (
	run: (configPath: string) => Promise<void>,
): Promise<void> => {
	const directory = await mkdtemp(join(tmpdir(), "updatenight-cli-test-"));
	try {
		await run(join(directory, "updatenight", "config.json"));
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
};

describe("CLI config", () => {
	test("missing and malformed files load as a guest", async () => {
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			expect(await store.load()).toEqual({ token: null });

			await store.save({ token: null });
			await Bun.write(configPath, "not-json");
			expect(await store.load()).toEqual({ token: null });
			expect(parseConfig('{"token":""}')).toEqual({ token: null });
		});
	});

	test("saves the token and clears it on logout", async () => {
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			await store.save({ token: "test-token" });
			expect(await store.load()).toEqual({ token: "test-token" });
			expect(await readFile(configPath, "utf8")).toContain(
				'"token": "test-token"',
			);

			await store.logout();
			expect(await store.load()).toEqual({ token: null });
		});
	});

	test("writes owner-only config permissions on Unix", async () => {
		if (process.platform === "win32") {
			return;
		}
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			await store.save({ token: "test-token" });
			expect((await stat(configPath)).mode & 0o777).toBe(0o600);
		});
	});

	test("uses platform config locations and honors an absolute XDG override", () => {
		expect(
			getConfigPath(
				{ XDG_CONFIG_HOME: "/tmp/config" },
				"linux",
				"/home/tester",
			),
		).toBe(join("/tmp/config", "updatenight", "config.json"));
		expect(
			getConfigPath(
				{ APPDATA: "C:\\Users\\tester\\AppData\\Roaming" },
				"win32",
				"C:\\Users\\tester",
			),
		).toBe(
			join("C:\\Users\\tester\\AppData\\Roaming", "updatenight", "config.json"),
		);
	});
});
