// Builds the npm package for the `un` CLI into dist/npm.
// The bundle runs on Bun (OpenTUI loads its native renderer through bun:ffi),
// so OpenTUI and React stay real dependencies and everything else is bundled.
// Publish with: bun run publish:npm (needs npm login or an NPM_TOKEN).
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const cliRoot = resolve(import.meta.dir, "..");
const outDir = join(cliRoot, "dist", "npm");
const entry = join(cliRoot, "src", "index.tsx");
const bundleName = "un.js";
const external = ["@opentui/*", "react", "react/*"];
const runtimeDependencies = ["@opentui/core", "@opentui/react", "react"];

interface SourcePackage {
	dependencies: Record<string, string>;
	name: string;
	optionalDependencies?: Record<string, string>;
	version: string;
}

const source = JSON.parse(
	await readFile(join(cliRoot, "package.json"), "utf8"),
) as SourcePackage;

function pick(names: string[]): Record<string, string> {
	const picked: Record<string, string> = {};
	for (const name of names) {
		const version = source.dependencies[name];
		if (!version || version.startsWith("workspace:")) {
			throw new Error(`Missing a publishable version for ${name}.`);
		}
		picked[name] = version;
	}
	return picked;
}

await rm(outDir, { force: true, recursive: true });
await mkdir(outDir, { recursive: true });

const result = await Bun.build({
	entrypoints: [entry],
	external,
	target: "bun",
});
const [output] = result.outputs;
if (!(result.success && output)) {
	for (const log of result.logs) {
		console.error(log);
	}
	throw new Error("The CLI bundle failed to build.");
}

const bundlePath = join(outDir, bundleName);
const code = (await output.text()).replace(/^#!.*\n/, "");
await writeFile(bundlePath, `#!/usr/bin/env bun\n${code}`);
await chmod(bundlePath, 0o755);

const manifest = {
	bin: { un: bundleName },
	dependencies: pick(runtimeDependencies),
	description:
		"Update Night in your terminal: browse AI tools, track your coding token use, and post progress updates.",
	engines: { bun: ">=1.2.0" },
	files: [bundleName, "README.md"],
	homepage: "https://updatenight.com/docs/cli",
	keywords: ["updatenight", "cli", "ai", "tokens", "claude-code", "codex"],
	license: "UNLICENSED",
	name: source.name,
	optionalDependencies: source.optionalDependencies ?? {},
	repository: {
		type: "git",
		url: "git+https://github.com/amajorai/updatenight.git",
	},
	type: "module",
	version: source.version,
};
await writeFile(
	join(outDir, "package.json"),
	`${JSON.stringify(manifest, null, "\t")}\n`,
);

const readme = `# Update Night CLI

\`un\` brings Update Night to your terminal. It needs [Bun](https://bun.sh) 1.2 or newer.

~~~sh
bun add -g ${source.name}
un login
~~~

- \`un\` opens the catalog browser.
- \`un usage\` totals your AI coding token use from Claude Code, Codex and Gemini CLI logs on this computer. Nothing is uploaded unless you run \`un usage --sync\` after turning on usage sharing.
- \`un progress\` drafts a short progress post from your recent commits and token use. It posts only after you say yes.

Run \`un --help\` for every command, or read the docs at https://updatenight.com/docs/cli.
`;
await writeFile(join(outDir, "README.md"), readme);

console.log(`Packed ${source.name}@${source.version} into ${outDir}`);
