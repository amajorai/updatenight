// Checks the npm package before `npm pack` writes it (the prepack script runs
// this after scripts/bundle.ts): the manifest is publishable, the bundle has
// no workspace imports, and `un --help` and `un --version` work through the
// bin the package installs, under Bun and under Node.
import { access, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const cliRoot = resolve(import.meta.dir, "..");

interface Manifest {
	bin: Record<string, string>;
	dependencies: Record<string, string>;
	files: string[];
	license?: string;
	name: string;
	optionalDependencies?: Record<string, string>;
	private?: boolean;
	version: string;
}

const manifest = JSON.parse(
	await readFile(join(cliRoot, "package.json"), "utf8")
) as Manifest;
const bundle = await readFile(join(cliRoot, "dist", "un.js"), "utf8");
const WORKSPACE_IMPORT = /from\s*["']@updatenight\//;
const LOCAL_VERSION = /^(workspace|catalog|file|link):/;

function fail(message: string): never {
	throw new Error(`npm package check failed: ${message}`);
}

if (manifest.private) {
	fail("package.json is private");
}
if (manifest.name !== "updatenight-cli") {
	fail(`unexpected name ${manifest.name}`);
}
if (manifest.bin.un !== "bin/un.js") {
	fail("the un bin must be bin/un.js");
}
if (!manifest.license) {
	fail("package.json has no license");
}
for (const file of manifest.files) {
	await access(join(cliRoot, file)).catch(() => fail(`${file} is missing`));
}
for (const [name, version] of Object.entries({
	...manifest.dependencies,
	...manifest.optionalDependencies,
})) {
	if (LOCAL_VERSION.test(version)) {
		fail(`${name} uses a local version (${version})`);
	}
}
if (!bundle.startsWith("#!/usr/bin/env bun\n")) {
	fail("dist/un.js must start with a Bun shebang");
}
if (WORKSPACE_IMPORT.test(bundle)) {
	fail("dist/un.js still imports a workspace package");
}

async function run(runtime: string, args: string[]): Promise<string> {
	const child = Bun.spawn([runtime, join(cliRoot, "bin", "un.js"), ...args], {
		stderr: "pipe",
		stdout: "pipe",
	});
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	]);
	if (exitCode !== 0) {
		fail(`${runtime} un ${args.join(" ")} exited ${exitCode}: ${stderr.trim()}`);
	}
	return stdout;
}

const runtimes = Bun.which("node") ? ["bun", "node"] : ["bun"];
for (const runtime of runtimes) {
	const help = await run(runtime, ["--help"]);
	for (const command of ["un usage", "un progress", "un login"]) {
		if (!help.includes(command)) {
			fail(`un --help under ${runtime} does not mention ${command}`);
		}
	}
	const version = (await run(runtime, ["--version"])).trim();
	if (version !== manifest.version) {
		fail(`un --version says ${version}, package.json ${manifest.version}`);
	}
}

console.log(
	`npm package check passed for ${manifest.name}@${manifest.version} (${runtimes.join(", ")}).`
);
