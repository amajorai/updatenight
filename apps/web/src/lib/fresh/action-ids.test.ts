import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Glob } from "bun";
import { SERVER_ACTION_ID_KEY } from "./action-id-key";

const ROOT = path.join(import.meta.dirname, "../../../../../");
const INLINE_DIRECTIVE = /^[ \t]+["']use (?:server|cache)/m;
const FILE_DIRECTIVE = /^["']use cache/m;

describe("the ids of server actions", () => {
	test("the key is 32 bytes and the same in every build", () => {
		expect(Buffer.from(SERVER_ACTION_ID_KEY, "base64")).toHaveLength(32);
		// Another value here gives every action a new id at the next deploy.
		expect(SERVER_ACTION_ID_KEY).toBe(
			"LCRLwwygKnnS6GpYqDEnCeiCdaieNCKIpqUQWMIJ4xU="
		);
	});

	// Next encrypts what an inline action closes over, and what a cached
	// function closes over, with this key. The key is public, so there must be
	// none: put the action in a file that starts with "use server".
	test("no action or cached function is inline", () => {
		const found: string[] = [];
		for (const pattern of [
			"apps/web/{app,src}/**/*.{ts,tsx}",
			"packages/*/src/**/*.{ts,tsx}",
		]) {
			for (const file of new Glob(pattern).scanSync({ cwd: ROOT })) {
				if (file.includes("node_modules")) {
					continue;
				}
				const code = readFileSync(path.join(ROOT, file), "utf8");
				if (INLINE_DIRECTIVE.test(code) || FILE_DIRECTIVE.test(code)) {
					found.push(file);
				}
			}
		}
		expect(found).toEqual([]);
	});
});
