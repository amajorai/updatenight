import { describe, expect, test } from "bun:test";
import {
	chmod,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import {
	protectCredentialFile,
	readCredentialFile,
	UnsafeCredentialPathError,
	writeCredentialFile,
} from "./credential-file.ts";

const PERMISSION_BITS = 0o777;
const isWindows = process.platform === "win32";

const withTempRoot = async (
	run: (root: string) => Promise<void>,
): Promise<void> => {
	const root = await mkdtemp(join(tmpdir(), "updatenight-cli-credential-"));
	try {
		await run(root);
	} finally {
		await removeTempFolder(root);
	}
};

/** Lists the access entries that icacls reports for a path. */
const windowsAccessEntries = async (path: string): Promise<string[]> => {
	const child = Bun.spawn(
		[join(process.env.SystemRoot ?? "", "System32", "icacls.exe"), path],
		{ stdin: "ignore", stdout: "pipe", stderr: "ignore" },
	);
	const [output, exitCode] = await Promise.all([
		new Response(child.stdout).text(),
		child.exited,
	]);
	expect(exitCode).toBe(0);
	return output
		.replace(path, "")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.includes(":("));
};

// Each test allows a minute because Windows applies permissions through system
// tools, which can be slow to start on a busy machine.
describe("credential file", () => {
	test("returns null when the file or its directory is missing", async () => {
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			expect(await readCredentialFile(filePath)).toBeNull();
			await mkdir(dirname(filePath));
			expect(await readCredentialFile(filePath)).toBeNull();
		});
	}, 60_000);

	test("writes, replaces, and reads back without leaving temporary files", async () => {
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			await writeCredentialFile(filePath, "first");
			await writeCredentialFile(filePath, "second");

			expect(await readCredentialFile(filePath)).toBe("second");
			expect(await readdir(dirname(filePath))).toEqual(["config.json"]);
		});
	}, 60_000);

	test("refuses a credential directory that is a link", async () => {
		await withTempRoot(async (root) => {
			const realDirectory = join(root, "elsewhere");
			const linkedDirectory = join(root, "updatenight");
			await mkdir(realDirectory);
			await writeFile(join(realDirectory, "config.json"), "linked");
			await symlink(realDirectory, linkedDirectory, "junction");
			const filePath = join(linkedDirectory, "config.json");

			await expect(readCredentialFile(filePath)).rejects.toBeInstanceOf(
				UnsafeCredentialPathError,
			);
			await expect(
				writeCredentialFile(filePath, "replacement"),
			).rejects.toBeInstanceOf(UnsafeCredentialPathError);
			expect(await readFile(join(realDirectory, "config.json"), "utf8")).toBe(
				"linked",
			);
			expect(await readdir(realDirectory)).toEqual(["config.json"]);
		});
	}, 60_000);

	test("refuses a credential path that is not a regular file", async () => {
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			await mkdir(filePath, { recursive: true });

			await expect(readCredentialFile(filePath)).rejects.toBeInstanceOf(
				UnsafeCredentialPathError,
			);
		});
	}, 60_000);

	test("does not read or write through a linked credential file on Unix", async () => {
		if (isWindows) {
			return;
		}
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			const victim = join(root, "victim");
			await mkdir(dirname(filePath));
			await writeFile(victim, "keep");
			await symlink(victim, filePath);

			await expect(readCredentialFile(filePath)).rejects.toBeInstanceOf(
				UnsafeCredentialPathError,
			);
			await writeCredentialFile(filePath, "secret");

			expect(await readFile(victim, "utf8")).toBe("keep");
			expect(await readCredentialFile(filePath)).toBe("secret");
		});
	}, 60_000);

	test("keeps the file and directory owner-only on Unix", async () => {
		if (isWindows) {
			return;
		}
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			await mkdir(dirname(filePath), { mode: 0o755 });
			await chmod(dirname(filePath), 0o755);
			await writeCredentialFile(filePath, "secret");

			expect((await stat(filePath)).mode & PERMISSION_BITS).toBe(0o600);
			expect((await stat(dirname(filePath))).mode & PERMISSION_BITS).toBe(
				0o700,
			);

			await chmod(filePath, 0o644);
			await chmod(dirname(filePath), 0o755);
			await protectCredentialFile(filePath);

			expect((await stat(filePath)).mode & PERMISSION_BITS).toBe(0o600);
			expect((await stat(dirname(filePath))).mode & PERMISSION_BITS).toBe(
				0o700,
			);
		});
	}, 60_000);

	test("grants access to the current user only on Windows", async () => {
		if (!isWindows) {
			return;
		}
		await withTempRoot(async (root) => {
			const filePath = join(root, "updatenight", "config.json");
			await writeCredentialFile(filePath, "secret");

			const fileEntries = await windowsAccessEntries(filePath);
			const directoryEntries = await windowsAccessEntries(dirname(filePath));
			expect(fileEntries).toHaveLength(1);
			expect(fileEntries[0]).toEndWith(":(F)");
			expect(directoryEntries).toHaveLength(1);
			expect(directoryEntries[0]).toEndWith(":(OI)(CI)(F)");
			expect(await readCredentialFile(filePath)).toBe("secret");

			const legacyPath = join(dirname(filePath), "legacy.json");
			await writeFile(legacyPath, "legacy");
			await protectCredentialFile(legacyPath);
			const legacyEntries = await windowsAccessEntries(legacyPath);
			expect(legacyEntries).toHaveLength(1);
			expect(legacyEntries[0]).toEndWith(":(F)");
			expect(legacyEntries[0]).not.toContain("(I)");
			expect(await readFile(legacyPath, "utf8")).toBe("legacy");
		});
	}, 60_000);
});
