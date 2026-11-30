import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const cliOnly = process.argv.includes("--cli");
// The server build image has no Cargo. The server check passes --no-rust here
// and runs the Rust tests in a container of their own.
const skipRust = process.argv.includes("--no-rust");
const ignoredTestPaths = ["apps/web-tanstack/e2e/**/*.spec.mjs"];
const args = ["test"];

if (cliOnly) {
	args.push("--max-concurrency=1", "apps/cli/src");
} else {
	args.push("--isolate");
}

if (process.platform === "win32") {
	ignoredTestPaths.push("apps/cli/src/tui.test.tsx");
}

for (const pattern of ignoredTestPaths) {
	args.push("--path-ignore-patterns", pattern);
}

const testProcess = spawn(process.execPath, args, {
	cwd: repositoryRoot,
	stdio: "inherit",
});

const bunExitCode = await new Promise<number>((resolve, reject) => {
	testProcess.once("error", reject);
	testProcess.once("exit", (code) => resolve(code ?? 1));
});

if (bunExitCode !== 0 || cliOnly || skipRust) {
	process.exitCode = bunExitCode;
} else {
	const rustTests = spawn(
		"cargo",
		["test", "--manifest-path", "apps/mcp/Cargo.toml", "--locked"],
		{ cwd: repositoryRoot, stdio: "inherit" }
	);
	process.exitCode = await new Promise<number>((resolve, reject) => {
		rustTests.once("error", reject);
		rustTests.once("exit", (code) => resolve(code ?? 1));
	});
}
