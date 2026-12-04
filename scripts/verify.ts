import { spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// The repository runs no hosted CI: GitHub bills hosted runners for a private
// repository. These are the checks that gate a deploy instead. They run in two
// places:
//   * inside the Docker builds (`--image server`, `--image web`,
//     `--image fumadocs`), on the host that builds the images, so a failed
//     check fails the build and the running version stays up;
//   * on a developer machine before a merge to master (`bun run verify`, or
//     `bun run verify:full` with the browser tests).

interface Step {
	command: string[];
	name: string;
}

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const VERSION_PINS: Step = {
	name: "Bun version pins and hosted runner guard",
	command: ["bun", "test", "scripts/bun-version-pins.test.ts"],
};

const WORKSPACE: Step[] = [
	VERSION_PINS,
	{ name: "Format and lint rules", command: ["bun", "run", "check"] },
	{ name: "Workspace types", command: ["bun", "run", "check-types"] },
	{ name: "Workspace tests", command: ["bun", "run", "test"] },
	// The page dates the docs image reads instead of the Git history.
	{
		name: "Docs page dates",
		command: ["bun", "apps/fumadocs/scripts/content-timestamps.ts", "--check"],
	},
];

const PROFILES: Record<string, Step[]> = {
	// apps/server/Dockerfile. `tsc -b` in apps/server also checks every
	// workspace package the server imports.
	"image:server": [
		VERSION_PINS,
		{
			name: "Server types",
			command: ["bun", "run", "--filter", "server", "check-types"],
		},
		{
			name: "Server and package tests",
			command: ["bun", "test", "--isolate", "./packages", "./apps/server"],
		},
	],
	// apps/web/Dockerfile. `next build` checks the web types itself.
	"image:web": [
		VERSION_PINS,
		{
			name: "Web tests",
			command: ["bun", "test", "--isolate", "./apps/web"],
		},
	],
	// apps/fumadocs/Dockerfile. `next build` checks the docs types itself.
	"image:fumadocs": [
		VERSION_PINS,
		{
			name: "Docs tests",
			command: ["bun", "test", "--isolate", "./apps/fumadocs"],
		},
	],
	workspace: WORKSPACE,
	full: [
		...WORKSPACE.filter((step) => step.name !== "Workspace tests"),
		{
			name: "Catalog manifest",
			command: ["bun", "run", "catalog:validate"],
		},
		{
			name: "All tests, browser tests included",
			command: ["bun", "run", "test:all"],
		},
	],
};

const profileName = (): string => {
	const args = process.argv.slice(2);
	const imageFlag = args.indexOf("--image");
	if (imageFlag !== -1) {
		return `image:${args[imageFlag + 1] ?? ""}`;
	}
	return args.includes("--full") ? "full" : "workspace";
};

const run = (step: Step): Promise<number> => {
	const [file = "", ...rest] = step.command;
	// The running Bun, so a step never picks up another Bun from PATH.
	const executable = file === "bun" ? process.execPath : file;
	const child = spawn(executable, rest, {
		cwd: repositoryRoot,
		stdio: "inherit",
	});
	return new Promise((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", (code) => resolve(code ?? 1));
	});
};

const name = profileName();
const steps = PROFILES[name];

if (steps === undefined) {
	process.stderr.write(
		`verify: unknown profile "${name}". Use no flag, --full, --image server, --image web or --image fumadocs.\n`
	);
	process.exit(2);
}

for (const step of steps) {
	const startedAt = Date.now();
	process.stdout.write(`\nverify: ${step.name}\n`);
	const exitCode = await run(step);
	const seconds = Math.round((Date.now() - startedAt) / 1000);
	if (exitCode !== 0) {
		process.stderr.write(
			`verify: FAILED at "${step.name}" after ${seconds} s (exit code ${exitCode})\n`
		);
		process.exit(exitCode);
	}
	process.stdout.write(`verify: passed "${step.name}" in ${seconds} s\n`);
}

process.stdout.write(`\nverify: all ${steps.length} steps passed (${name})\n`);
