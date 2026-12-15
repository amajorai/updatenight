#!/usr/bin/env node
// The `un` command of the npm package. The CLI runs on Bun (OpenTUI draws the
// terminal UI through bun:ffi), so under Node this starts Bun with the same
// arguments, and under Bun it loads the CLI directly.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bundle = fileURLToPath(new URL("../dist/un.js", import.meta.url));
// In a checkout of the repository there is no bundle until it is packed.
const app = existsSync(bundle)
	? bundle
	: fileURLToPath(new URL("../src/index.tsx", import.meta.url));

if (typeof globalThis.Bun === "undefined") {
	const result = spawnSync("bun", [app, ...process.argv.slice(2)], {
		stdio: "inherit",
	});
	if (result.error) {
		const missing = result.error.code === "ENOENT";
		process.stderr.write(
			missing
				? "un: un runs on Bun 1.2 or newer. Install it from https://bun.sh, then run un again.\n"
				: `un: could not start Bun: ${result.error.message}\n`
		);
		process.exit(1);
	}
	if (result.signal) {
		process.kill(process.pid, result.signal);
	}
	process.exit(result.status ?? 1);
} else {
	await import(app);
}
