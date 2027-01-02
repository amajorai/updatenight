// The tests that need a real MongoDB. The normal test jobs have none and skip
// them, so they run here, next to the site, each in a throwaway database of
// its own that it drops at the end.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO } from "./real-site.stack.mjs";

// Never from the environment: the tests write.
const SERVER = "mongodb://127.0.0.1:27117";
const ADDRESSES = {
	// This one adds the slash by itself.
	BULK_TEST_MONGO_URL: SERVER,
	LIBRARY_TEST_MONGO_URL: `${SERVER}/`,
	NEWSLETTER_TEST_MONGO_URL: `${SERVER}/`,
	PUBLIC_WRITE_TEST_MONGO_URL: `${SERVER}/`,
	QUOTA_TEST_MONGO_URL: `${SERVER}/`,
	REPLIES_MIGRATION_TEST_MONGO_URL: `${SERVER}/`,
	TEXT_INDEX_TEST_MONGO_URL: `${SERVER}/`,
};
const ASKS = /[A-Z]+_TEST_MONGO_URL|\.\/readers\.fixtures\.ts/;
const PASSED = /^\s*[1-9]\d* pass$/m;
const LEFT_OUT = /^\s*[1-9]\d* skip$/m;
const AT_ONCE = 4;
const FILE_MS = 180_000;
// Beside the whole site, making a database with its indexes takes longer than
// the five seconds a test and its hooks have by default.
const TEST_MS = 60_000;

/** Every test file of the packages that asks for a database. */
function files() {
	return readdirSync(path.join(REPO, "packages"), { recursive: true })
		.map((file) => file.replaceAll("\\", "/"))
		.filter(
			(file) =>
				file.includes("/src/") &&
				file.endsWith(".test.ts") &&
				!file.includes("node_modules")
		)
		.map((file) => `packages/${file}`)
		.filter((file) => ASKS.test(readFileSync(path.join(REPO, file), "utf8")))
		.sort();
}

/** Runs one file. Gives what it said when a test failed or was left out. */
function run(file) {
	return new Promise((resolve) => {
		const child = spawn(
			"bun",
			["test", "--isolate", `--timeout=${TEST_MS}`, `./${file}`],
			{
				cwd: REPO,
				env: { ...process.env, ...ADDRESSES, SKIP_ENV_VALIDATION: "1" },
				timeout: FILE_MS,
			}
		);
		let words = "";
		for (const stream of [child.stdout, child.stderr]) {
			stream.on("data", (part) => {
				words += part;
			});
		}
		child.on("error", (error) => resolve(`${file}: ${error.message}`));
		child.on("close", (code) => {
			console.log(`${file}\n${words}`);
			const fine = code === 0 && PASSED.test(words) && !LEFT_OUT.test(words);
			resolve(fine ? null : file);
		});
	});
}

export const scenes = [
	{
		name: "all",
		play: async ({ view }) => {
			// There is nothing to see, so one view of one browser is enough.
			if (
				view.name !== "1440-light" ||
				process.env.WEB_E2E_BROWSER === "webkit"
			) {
				return;
			}
			const waiting = files();
			assert.ok(waiting.length > 20, `only ${waiting.length} files found`);
			const failed = [];
			await Promise.all(
				Array.from({ length: AT_ONCE }, async () => {
					for (let file = waiting.shift(); file; file = waiting.shift()) {
						failed.push(await run(file));
					}
				})
			);
			assert.deepEqual(failed.filter(Boolean), []);
		},
	},
];
