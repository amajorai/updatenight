import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
	checkTempFolder,
	removeTempFolder,
	UnsafeTempFolderError,
} from "./temp-folder.ts";

// Each refused path must still exist afterwards: the guard deletes nothing.
async function expectRefused(path: string | undefined) {
	await expect(removeTempFolder(path)).rejects.toBeInstanceOf(
		UnsafeTempFolderError
	);
	if (path?.trim()) {
		expect(existsSync(path)).toBe(true);
	}
}

describe("removeTempFolder", () => {
	test("refuses an empty or missing path", async () => {
		await expectRefused("");
		await expectRefused("   ");
		await expectRefused(undefined);
		expect(existsSync(process.cwd())).toBe(true);
	});

	test("refuses the current folder and its parents", async () => {
		const here = process.cwd();
		await expectRefused(here);
		await expectRefused(".");
		await expectRefused(dirname(here));
		await expectRefused(resolve(here, "..", ".."));
	});

	// Paths that lie outside the temp folder wherever the repo is checked out
	// (a checkout inside the temp folder must not make this test delete it).
	test("refuses a path outside the temp folder, and the temp folder itself", async () => {
		const temp = resolve(tmpdir());
		await expectRefused(dirname(temp));
		await expectRefused(resolve("/"));
		await expectRefused(temp);
		expect(() => checkTempFolder(join(temp, "..", "un-not-temp"))).toThrow(
			UnsafeTempFolderError
		);
	});

	test("removes a real temp folder with its files", async () => {
		const folder = await mkdtemp(join(tmpdir(), "un-temp-folder-test-"));
		await writeFile(join(folder, "file.txt"), "made by the test");
		expect(checkTempFolder(folder)).toBe(resolve(folder));
		await removeTempFolder(folder);
		expect(existsSync(folder)).toBe(false);
	});
});
