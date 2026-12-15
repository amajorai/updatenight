// Builds dist/un.js, the CLI that the npm package ships (`npm pack` runs this
// through the prepack script). The bundle runs on Bun: OpenTUI loads its
// native renderer through bun:ffi, so OpenTUI and React stay real
// dependencies of the package and everything else, the workspace packages
// and zod included, is bundled in.
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const cliRoot = resolve(import.meta.dir, "..");
const outDir = join(cliRoot, "dist");
const bundlePath = join(outDir, "un.js");
const SHEBANG = /^#!.*\n/;

await mkdir(outDir, { recursive: true });
await rm(bundlePath, { force: true });

const result = await Bun.build({
	entrypoints: [join(cliRoot, "src", "index.tsx")],
	external: ["@opentui/*", "react", "react/*"],
	target: "bun",
});
const [output] = result.outputs;
if (!(result.success && output)) {
	for (const log of result.logs) {
		console.error(log);
	}
	throw new Error("The CLI bundle failed to build.");
}

const code = (await output.text()).replace(SHEBANG, "");
await writeFile(bundlePath, `#!/usr/bin/env bun\n${code}`);
await chmod(bundlePath, 0o755);

console.log(`Bundled the CLI into ${bundlePath}`);
