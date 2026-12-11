import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Committed page dates, keyed by the page path relative to apps/web
 * (`content/docs/...mdx`). A Docker build gets a shallow clone or no Git at
 * all, so it reads the dates from this file instead of the history.
 * Written by `bun run docs:timestamps` and by the pre-commit hook.
 */
export const MANIFEST_FILE = "content-timestamps.json";

/**
 * The last commit date of one file, or "" when Git has none. Moves do not
 * count: the docs moved from apps/fumadocs into apps/web, and a page keeps the
 * date of its last real change, through its old path too.
 */
export async function gitDate(cwd: string, relativePath: string) {
	const { stdout } = await execFileAsync(
		"git",
		[
			"log",
			"-1",
			"--follow",
			"--diff-filter=AM",
			"--format=%aI",
			"--",
			relativePath,
		],
		{ cwd, encoding: "utf8", timeout: 10_000 }
	);
	return stdout.trim();
}

/**
 * True only in a clone with its full history. A shallow clone dates every file
 * at its one commit, and a copy without Git has no dates at all, so neither
 * may be read as page dates.
 */
export async function hasFullHistory(cwd: string) {
	try {
		const { stdout } = await execFileAsync(
			"git",
			["rev-parse", "--is-shallow-repository"],
			{ cwd, encoding: "utf8", timeout: 10_000 }
		);
		return stdout.trim() === "false";
	} catch {
		return false;
	}
}

/** The manifest's dates, or an empty map when the file is missing. */
export function readManifest(appDir: string): Record<string, string> {
	const file = path.join(appDir, MANIFEST_FILE);
	if (!existsSync(file)) {
		return {};
	}
	return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

/** Manifest keys use forward slashes on every OS. */
export function manifestKey(appDir: string, filePath: string) {
	return path.relative(appDir, filePath).split(path.sep).join("/");
}

/**
 * A hook writes a staged page's date seconds before Git records the commit, so
 * a manifest date counts as current within this margin of the Git date.
 */
export const DATE_TOLERANCE_MS = 60 * 60 * 1000;

/** Pages whose manifest date is missing, extra or off from the Git date. */
export function staleEntries(
	expected: Record<string, string>,
	actual: Record<string, string>,
	toleranceMs = DATE_TOLERANCE_MS
) {
	const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
	return [...keys].sort().filter((key) => {
		const want = expected[key];
		const have = actual[key];
		if (want === undefined || have === undefined) {
			return true;
		}
		const gap = Math.abs(Date.parse(want) - Date.parse(have));
		return Number.isNaN(gap) || gap > toleranceMs;
	});
}

/**
 * The date lookup for the lastModified plugin: Git where the full history is
 * there, the committed manifest everywhere else.
 */
export function createDateLookup(appDir: string) {
	const fullHistory = hasFullHistory(appDir);
	let manifest: Record<string, string> | undefined;
	return async (filePath: string) => {
		const key = manifestKey(appDir, filePath);
		if (await fullHistory) {
			return gitDate(appDir, key);
		}
		manifest ??= readManifest(appDir);
		return manifest[key] ?? "";
	};
}
