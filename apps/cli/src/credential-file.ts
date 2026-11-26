import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import {
	chmod,
	lstat,
	mkdir,
	open,
	readFile,
	rename,
	unlink,
} from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";

const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const WINDOWS_USER_SID = /"(S-1-\d+(?:-\d+)+)"\s*$/;

type PrivatePathKind = "directory" | "file";

/**
 * Thrown when the credential path is a symbolic link or another kind of file
 * that the CLI must not read from or write through.
 */
export class UnsafeCredentialPathError extends Error {
	override readonly name = "UnsafeCredentialPathError";
}

const isMissing = (error: unknown): boolean =>
	error instanceof Error && "code" in error && error.code === "ENOENT";

const lstatIfPresent = async (path: string): Promise<Stats | null> => {
	try {
		return await lstat(path);
	} catch (error) {
		if (isMissing(error)) {
			return null;
		}
		throw error;
	}
};

const assertRealDirectory = (stats: Stats, directory: string): void => {
	if (stats.isSymbolicLink() || !stats.isDirectory()) {
		throw new UnsafeCredentialPathError(
			`Refusing to use ${directory} for credentials because it is not a real directory.`,
		);
	}
};

const runWindowsTool = async (
	name: string,
	args: readonly string[],
): Promise<string> => {
	const systemRoot = process.env.SystemRoot ?? process.env.windir;
	if (!(systemRoot && isAbsolute(systemRoot))) {
		throw new Error("The Windows system directory is unavailable.");
	}
	// An absolute path keeps a program planted on PATH from being run instead.
	const child = Bun.spawn([join(systemRoot, "System32", name), ...args], {
		stdin: "ignore",
		stdout: "pipe",
		stderr: "ignore",
	});
	const [output, exitCode] = await Promise.all([
		new Response(child.stdout).text(),
		child.exited,
	]);
	if (exitCode !== 0) {
		throw new Error(`${name} exited with code ${exitCode}.`);
	}
	return output;
};

const readWindowsUserSid = async (): Promise<string> => {
	const output = await runWindowsTool("whoami.exe", [
		"/user",
		"/fo",
		"csv",
		"/nh",
	]);
	const sid = WINDOWS_USER_SID.exec(output.trim())?.[1];
	if (!sid) {
		throw new Error("Could not identify the current Windows user.");
	}
	return sid;
};

let windowsUserSid: Promise<string> | undefined;

/**
 * Leaves the owner as the only principal with access. Unix uses mode bits.
 * Windows replaces inherited access with one full-control entry for the
 * current user, which a directory also passes on to the files inside it.
 */
const restrictToOwner = async (
	path: string,
	kind: PrivatePathKind,
): Promise<void> => {
	try {
		if (process.platform !== "win32") {
			await chmod(path, kind === "directory" ? DIRECTORY_MODE : FILE_MODE);
			return;
		}
		windowsUserSid ??= readWindowsUserSid();
		const sid = await windowsUserSid;
		const access = kind === "directory" ? "(OI)(CI)(F)" : "(F)";
		await runWindowsTool("icacls.exe", [
			path,
			"/inheritance:r",
			"/grant:r",
			`*${sid}:${access}`,
		]);
	} catch (error) {
		throw new Error(`Could not make ${path} private to the current user.`, {
			cause: error,
		});
	}
};

/**
 * Reads the credential file, or returns null when it does not exist. A
 * symbolic link in place of the file or its directory is refused, so another
 * file cannot be read in its place.
 */
export const readCredentialFile = async (
	filePath: string,
): Promise<string | null> => {
	const directory = dirname(filePath);
	const directoryStats = await lstatIfPresent(directory);
	if (!directoryStats) {
		return null;
	}
	assertRealDirectory(directoryStats, directory);

	const fileStats = await lstatIfPresent(filePath);
	if (!fileStats) {
		return null;
	}
	if (fileStats.isSymbolicLink() || !fileStats.isFile()) {
		throw new UnsafeCredentialPathError(
			`Refusing to read credentials from ${filePath} because it is not a regular file. Run un logout to replace it.`,
		);
	}
	return readFile(filePath, "utf8");
};

/**
 * Repairs the permissions of an existing credential file and its directory,
 * for example one written by an older CLI release.
 */
export const protectCredentialFile = async (
	filePath: string,
): Promise<void> => {
	await restrictToOwner(dirname(filePath), "directory");
	await restrictToOwner(filePath, "file");
};

/**
 * Writes the credential file atomically. The content goes to a new private
 * temporary file that is then renamed over the destination, so a symbolic
 * link planted at the destination is replaced instead of written through and
 * a failed write cannot leave a truncated file behind.
 */
export const writeCredentialFile = async (
	filePath: string,
	content: string,
): Promise<void> => {
	const directory = dirname(filePath);
	await mkdir(directory, { recursive: true, mode: DIRECTORY_MODE });
	assertRealDirectory(await lstat(directory), directory);
	await restrictToOwner(directory, "directory");

	const temporaryPath = join(
		directory,
		`.credential-${process.pid}-${randomUUID()}`,
	);
	try {
		const file = await open(temporaryPath, "wx", FILE_MODE);
		try {
			await restrictToOwner(temporaryPath, "file");
			await file.writeFile(content, "utf8");
			await file.sync();
		} finally {
			await file.close();
		}
		await rename(temporaryPath, filePath);
	} catch (error) {
		await unlink(temporaryPath).catch(() => undefined);
		throw error;
	}
};
