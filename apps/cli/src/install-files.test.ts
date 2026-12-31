import { afterEach, describe, expect, it } from "bun:test";
import { lstat, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import { writeInstallFileBundle } from "./install-files.ts";

const temporaryDirectories: string[] = [];

async function createDirectory(): Promise<string> {
	const directory = await mkdtemp(join(tmpdir(), "updatenight-install-"));
	temporaryDirectories.push(directory);
	return directory;
}

afterEach(async () => {
	for (const directory of temporaryDirectories.splice(0)) {
		await removeTempFolder(directory);
	}
});

describe("install file writer", () => {
	it("writes safe relative paths and is idempotent", async () => {
		const directory = await createDirectory();
		const bundle = {
			files: [
				{
					content: "export const ready = true;\n",
					path: "src/components/card.tsx",
				},
			],
			integrationPlan: "Install the component dependencies first.",
		};

		const first = await writeInstallFileBundle(bundle, directory);
		const second = await writeInstallFileBundle(bundle, directory);

		expect(first.files).toEqual([
			{ path: "src/components/card.tsx", status: "written" },
		]);
		expect(second.files).toEqual([
			{ path: "src/components/card.tsx", status: "unchanged" },
		]);
		expect(second.integrationPlan).toBe(
			"Install the component dependencies first.",
		);
		expect(
			await readFile(join(directory, "src/components/card.tsx"), "utf8"),
		).toBe("export const ready = true;\n");
	});

	it("preflights conflicts before writing any files", async () => {
		const directory = await createDirectory();
		await writeFile(join(directory, "existing.ts"), "keep this", "utf8");

		await expect(
			writeInstallFileBundle(
				{
					files: [
						{ content: "new file", path: "new.ts" },
						{ content: "replace", path: "existing.ts" },
					],
				},
				directory,
			),
		).rejects.toThrow("Use --force to replace it.");

		await expect(readFile(join(directory, "new.ts"), "utf8")).rejects.toThrow();
		expect(await readFile(join(directory, "existing.ts"), "utf8")).toBe(
			"keep this",
		);
	});

	it("validates catalog paths before writing and supports dry runs", async () => {
		const directory = await createDirectory();
		await expect(
			writeInstallFileBundle(
				{ files: [{ content: "outside", path: "../outside.ts" }] },
				directory,
			),
		).rejects.toThrow("safe relative path");

		const result = await writeInstallFileBundle(
			{ files: [{ content: "planned", path: "src/planned.ts" }] },
			directory,
			{ dryRun: true },
		);

		expect(result.files).toEqual([
			{ path: "src/planned.ts", status: "written" },
		]);
		await expect(
			readFile(join(directory, "src/planned.ts"), "utf8"),
		).rejects.toThrow();
	});

	it("a dry run does not make the selected directory", async () => {
		const parent = await createDirectory();
		const directory = join(parent, "new", "app");
		const result = await writeInstallFileBundle(
			{ files: [{ content: "planned", path: "src/planned.ts" }] },
			directory,
			{ dryRun: true },
		);
		expect(result.directory).toBe(directory);
		expect(result.files).toEqual([
			{ path: "src/planned.ts", status: "written" },
		]);
		await expect(lstat(join(parent, "new"))).rejects.toThrow("ENOENT");
	});

	it("replaces a regular existing file only when force is enabled", async () => {
		const directory = await createDirectory();
		const target = join(directory, "src/button.tsx");
		await mkdir(join(directory, "src"), { recursive: true });
		await writeFile(target, "old source", "utf8");

		const result = await writeInstallFileBundle(
			{ files: [{ content: "new source", path: "src/button.tsx" }] },
			directory,
			{ force: true },
		);

		expect(result.files).toEqual([
			{ path: "src/button.tsx", status: "written" },
		]);
		expect(await readFile(target, "utf8")).toBe("new source");
	});
});
