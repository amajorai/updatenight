import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { USAGE_NAME_MAX } from "@updatenight/types/usage";

const READ_CHUNK_BYTES = 1024 * 1024;
// A colon ends a drive letter ("C:") or a URL scheme, so it splits too: the
// API refuses a project name that holds one.
const PATH_SEPARATORS = /[\\/:]+/;
const CONTROL_CHARACTERS = /\p{Cc}/gu;

/** The name used when a log does not say which folder it ran in. */
export const UNKNOWN_PROJECT = "unknown";

/**
 * The last part of a working folder's path, for example "updatenight" for
 * "/home/me/code/updatenight" or "D:\\Code\\updatenight". Logs written on
 * Windows and on Unix use different separators, so both are split on.
 */
export const projectName = (cwd: unknown): string => {
	if (typeof cwd !== "string") {
		return UNKNOWN_PROJECT;
	}
	const parts = cwd
		.replace(CONTROL_CHARACTERS, "")
		.split(PATH_SEPARATORS)
		.filter((part) => part.trim().length > 0);
	const last = parts.at(-1)?.trim();
	return last ? last.slice(0, USAGE_NAME_MAX) : UNKNOWN_PROJECT;
};

/** A model id cleaned for display and storage. */
export const modelName = (model: unknown): string | null => {
	if (typeof model !== "string") {
		return null;
	}
	const name = model.replace(CONTROL_CHARACTERS, "").trim();
	return name ? name.slice(0, USAGE_NAME_MAX) : null;
};

/**
 * Every file under `root` whose name passes `accept` and that was modified at
 * or after `sinceMs`. Logs are only ever appended to, so a file last written
 * before the window cannot hold a line inside it. A missing root is empty.
 */
export const listFiles = async (
	root: string,
	accept: (name: string) => boolean,
	sinceMs: number,
): Promise<string[]> => {
	const found: string[] = [];
	const walk = async (directory: string): Promise<void> => {
		let entries: import("node:fs").Dirent[];
		try {
			entries = await readdir(directory, { withFileTypes: true });
		} catch {
			return;
		}
		await Promise.all(
			entries.map(async (entry) => {
				const path = join(directory, entry.name);
				if (entry.isDirectory()) {
					await walk(path);
					return;
				}
				if (!(entry.isFile() && accept(entry.name))) {
					return;
				}
				try {
					if ((await stat(path)).mtimeMs >= sinceMs) {
						found.push(path);
					}
				} catch {
					// A file removed while scanning is skipped.
				}
			}),
		);
	};
	await walk(root);
	return found.sort();
};

/**
 * Reads a text file one line at a time without loading it whole, so logs of
 * hundreds of megabytes stay cheap. A file that cannot be read yields nothing.
 */
export async function* readLines(path: string): AsyncGenerator<string> {
	const decoder = new TextDecoder();
	let rest = "";
	try {
		for await (const chunk of createReadStream(path, {
			highWaterMark: READ_CHUNK_BYTES,
		})) {
			rest += decoder.decode(chunk as Uint8Array, { stream: true });
			let start = 0;
			let end = rest.indexOf("\n", start);
			while (end !== -1) {
				yield rest.slice(start, end);
				start = end + 1;
				end = rest.indexOf("\n", start);
			}
			rest = rest.slice(start);
		}
	} catch {
		// Unreadable files count as empty.
	}
	rest += decoder.decode();
	if (rest.length > 0) {
		yield rest;
	}
}

/** Parses one JSON line, or returns null for a bad line. */
export const parseJsonLine = (line: string): unknown => {
	try {
		return JSON.parse(line);
	} catch {
		return null;
	}
};

/** True for a plain JSON object. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Runs `work` over `items` with at most `limit` running at once. */
export const forEachLimited = async <T>(
	items: readonly T[],
	limit: number,
	work: (item: T) => Promise<void>,
): Promise<void> => {
	let next = 0;
	const worker = async (): Promise<void> => {
		while (next < items.length) {
			const item = items[next];
			next += 1;
			if (item !== undefined) {
				await work(item);
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, worker),
	);
};
