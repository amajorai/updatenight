// Checks the package that pack-npm.ts wrote before anyone publishes it.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const outDir = resolve(import.meta.dir, "..", "dist", "npm");
const manifest = JSON.parse(
	await readFile(join(outDir, "package.json"), "utf8"),
) as {
	bin: Record<string, string>;
	dependencies: Record<string, string>;
	name: string;
};
const bundle = await readFile(join(outDir, "un.js"), "utf8");

function fail(message: string): never {
	throw new Error(`npm package check failed: ${message}`);
}

if (manifest.name !== "updatenight-cli") {
	fail(`unexpected name ${manifest.name}`);
}
if (manifest.bin.un !== "un.js") {
	fail("the un bin must point at un.js");
}
for (const [name, version] of Object.entries(manifest.dependencies)) {
	if (version.startsWith("workspace:") || version.startsWith("catalog:")) {
		fail(`${name} uses a workspace version`);
	}
}
if (!bundle.startsWith("#!/usr/bin/env bun\n")) {
	fail("un.js must start with a Bun shebang");
}
if (/from\s*["']@updatenight\//.test(bundle)) {
	fail("un.js still imports a workspace package");
}

const child = Bun.spawn(["bun", join(outDir, "un.js"), "--help"], {
	stderr: "pipe",
	stdout: "pipe",
});
const [stdout, stderr, exitCode] = await Promise.all([
	new Response(child.stdout).text(),
	new Response(child.stderr).text(),
	child.exited,
]);
if (exitCode !== 0) {
	fail(`un --help exited with ${exitCode}: ${stderr.trim()}`);
}
for (const command of ["un usage", "un progress", "un login"]) {
	if (!stdout.includes(command)) {
		fail(`un --help does not mention ${command}`);
	}
}

console.log(`npm package check passed for ${manifest.name}.`);
