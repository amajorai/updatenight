import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { loadServiceWorker, publicFile } from "./sw-harness";

const PART_FILE = /^sw-[a-z]+\.js$/;
/** The alerts part is optional, and sw-remove.js is a worker of its own. */
const NOT_REQUIRED = ["sw-push.js", "sw-remove.js"];

describe("the parts of sw.js", () => {
	const { parts } = loadServiceWorker();

	test("every file is loaded, once", () => {
		const files = readdirSync(join(import.meta.dirname, "../../../public"));
		const required = files.filter(
			(file) => PART_FILE.test(file) && !NOT_REQUIRED.includes(file)
		);
		const loaded = parts.map((address) => address.split("?")[0]?.slice(1));
		expect(required.length).toBeGreaterThan(0);
		expect(loaded.sort()).toEqual(required.sort());
	});

	test("PARTS in sw.js is the checksum of the parts as they are now", () => {
		const hash = createHash("sha256");
		for (const address of parts) {
			hash.update(publicFile(address));
		}
		// After a change in a part, put the expected value into PARTS.
		const checksum = hash.digest("hex").slice(0, 12);
		expect([
			...new Set(parts.map((address) => address.split("?v=")[1])),
		]).toEqual([checksum]);
	});

	test("the worker does not install when a part can not be loaded", () => {
		for (const address of parts) {
			expect(() => loadServiceWorker({ missing: address })).toThrow(
				"NetworkError"
			);
		}
	});
});
