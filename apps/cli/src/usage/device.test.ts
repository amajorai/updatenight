import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import { createConfigStore } from "../config.ts";
import { loadDeviceId } from "./device.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const withTempFolder = async (
	run: (folder: string) => Promise<void>,
): Promise<void> => {
	const directory = await mkdtemp(join(tmpdir(), "updatenight-cli-test-"));
	try {
		await run(join(directory, "updatenight"));
	} finally {
		await removeTempFolder(directory);
	}
};

// Saving on Windows runs system tools to set permissions, which can be slow
// to start on a busy machine, so these tests allow a full minute.
describe("loadDeviceId", () => {
	test("makes a random id once and keeps it", async () => {
		await withTempFolder(async (folder) => {
			const first = await loadDeviceId(join(folder, "device.json"));

			expect(first).toMatch(UUID);
			expect(await loadDeviceId(join(folder, "device.json"))).toBe(first);
			expect(await loadDeviceId(join(folder, "other.json"))).not.toBe(first);
			expect(await readFile(join(folder, "device.json"), "utf8")).not.toContain(
				hostname(),
			);
		});
	}, 60_000);

	test("keeps the id through a sign-in and a logout", async () => {
		await withTempFolder(async (folder) => {
			const store = createConfigStore(join(folder, "config.json"));
			const before = await loadDeviceId(join(folder, "device.json"));
			await store.save({ token: "test-token" });
			await store.logout();

			expect(await loadDeviceId(join(folder, "device.json"))).toBe(before);
		});
	}, 60_000);

	test("makes a new id when the file is damaged", async () => {
		await withTempFolder(async (folder) => {
			const path = join(folder, "device.json");
			await Bun.write(path, '{"device":"my-laptop"}');
			const device = await loadDeviceId(path);

			expect(device).toMatch(UUID);
			expect(await loadDeviceId(path)).toBe(device);
		});
	}, 60_000);
});
