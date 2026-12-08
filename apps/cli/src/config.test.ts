import { describe, expect, test } from "bun:test";
import {
	chmod,
	mkdir,
	mkdtemp,
	readFile,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import { createConfigStore, getConfigPath, parseConfig } from "./config.ts";

const PERMISSION_BITS = 0o777;

const withTempConfig = async (
	run: (configPath: string) => Promise<void>,
): Promise<void> => {
	const directory = await mkdtemp(join(tmpdir(), "updatenight-cli-test-"));
	try {
		await run(join(directory, "updatenight", "config.json"));
	} finally {
		await removeTempFolder(directory);
	}
};

describe("CLI config", () => {
	// Saving on Windows runs system tools to set permissions, which can be slow
	// to start on a busy machine, so the tests that save allow a full minute.
	test("missing and malformed files load as a guest", async () => {
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			expect(await store.load()).toEqual({ token: null });

			await store.save({ token: null });
			await Bun.write(configPath, "not-json");
			expect(await store.load()).toEqual({ token: null });
			expect(parseConfig('{"token":""}')).toEqual({ token: null });
		});
	}, 60_000);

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
	}, 60_000);

	test("writes owner-only config permissions on Unix", async () => {
		if (process.platform === "win32") {
			return;
		}
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			await store.save({ token: "test-token" });
			expect((await stat(configPath)).mode & PERMISSION_BITS).toBe(0o600);
			expect((await stat(dirname(configPath))).mode & PERMISSION_BITS).toBe(
				0o700,
			);
		});
	});

	test("tightens a token file left readable by an older release on Unix", async () => {
		if (process.platform === "win32") {
			return;
		}
		await withTempConfig(async (configPath) => {
			const store = createConfigStore(configPath);
			await store.save({ token: "test-token" });
			await chmod(configPath, 0o644);
			await chmod(dirname(configPath), 0o755);

			expect(await store.load()).toEqual({ token: "test-token" });
			expect((await stat(configPath)).mode & PERMISSION_BITS).toBe(0o600);
			expect((await stat(dirname(configPath))).mode & PERMISSION_BITS).toBe(
				0o700,
			);
		});
	});

	test("refuses a linked config file and replaces it on logout on Unix", async () => {
		if (process.platform === "win32") {
			return;
		}
		await withTempConfig(async (configPath) => {
			const victim = join(dirname(dirname(configPath)), "victim");
			await mkdir(dirname(configPath));
			await writeFile(victim, '{"token":"not-yours"}');
			await symlink(victim, configPath);
			const store = createConfigStore(configPath);

			await expect(store.load()).rejects.toThrow("not a regular file");
			await store.logout();

			expect(await readFile(victim, "utf8")).toBe('{"token":"not-yours"}');
			expect(await store.load()).toEqual({ token: null });
		});
	});

	test("never reads or writes credentials at a relative path", async () => {
		const store = createConfigStore(join("relative", "config.json"));

		expect(await store.load()).toEqual({ token: null });
		await expect(store.save({ token: "test-token" })).rejects.toThrow(
			"config directory is unavailable",
		);
		expect(
			getConfigPath(
				{ APPDATA: "relative\\AppData" },
				"win32",
				"C:\\Users\\tester",
			),
		).toBe(
			join(
				"C:\\Users\\tester",
				"AppData",
				"Roaming",
				"updatenight",
				"config.json",
			),
		);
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
