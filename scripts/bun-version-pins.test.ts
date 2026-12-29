import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";

// The lockfile is written by the Bun version in `packageManager`. An image or
// workflow on another version can fail `bun install --frozen-lockfile` or
// resolve differently. This file runs first in every Docker build
// (scripts/verify.ts), which is what gates a deploy.

const root = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, root), "utf8");

const manifest = JSON.parse(await read("package.json")) as {
	packageManager?: string;
};
const pinned = manifest.packageManager?.replace("bun@", "") ?? "";

const EXACT_BUN = /^bun@\d+\.\d+\.\d+$/;
const WORKFLOW_PIN = /bun-version:\s*["']?([^\s"']+)/g;
const RUNS_ON = /^\s*runs-on:\s*(.+)$/gm;
// Larger runners carry other names and are billed for a public repository too.
const FREE_HOSTED =
	/^(ubuntu-(latest|\d\d\.\d\d)|windows-(latest|\d{4})|macos-(latest|\d\d))$/;
const USES = /^\s*(?:-\s+)?uses:\s*(\S+)/gm;
const PINNED_ACTION = /^(\.\/\S+|[\w.-]+\/[\w./-]+@[0-9a-f]{40})$/;
const READ_ONLY_DEFAULT = /^permissions:\n {2}contents: read\n(?! )/m;
const NEEDS_SECRET = /\$\{\{[^}]*\bsecrets\b|^\s*secrets:/m;
const ONE_SCAN_AT_A_TIME =
	/^concurrency:\s+group: codeql\s+cancel-in-progress: false\s*$/m;
const ONE_LANGUAGE_AT_A_TIME = /^\s+max-parallel: 1\s*$/m;
const BUN_ACTION = ".github/actions/setup-bun/action.yml";
const BUN_ACTION_PIN = /BUN_VERSION:\s*["']?([^\s"']+)/;
const BUN_IMAGE = /^FROM\s+oven\/bun:(\S+)/gm;
const UNTAGGED_BUN_IMAGE = /^FROM\s+oven\/bun(\s|$)/m;

const workflowNames = async (): Promise<string[]> => {
	const names = await readdir(new URL(".github/workflows/", root)).catch(
		() => [] as string[]
	);
	return names.filter(
		(name) => name.endsWith(".yml") || name.endsWith(".yaml")
	);
};

test("packageManager pins an exact Bun version", () => {
	expect(manifest.packageManager).toMatch(EXACT_BUN);
});

// The repository is public, so GitHub's standard runners are free. A runner of
// our own is not allowed: the checks once froze the live server, and a public
// repository must not hand its workflows a machine we keep.
test("every workflow runs on a free GitHub-hosted runner", async () => {
	for (const name of await workflowNames()) {
		const text = await read(`.github/workflows/${name}`);
		const runners = [...text.matchAll(RUNS_ON)].map((match) =>
			(match[1] ?? "").trim()
		);
		// A workflow that only calls another one names no runner here, and the
		// called workflow could still bill, so every workflow must name its own.
		expect({ name, namesRunner: runners.length > 0 }).toEqual({
			name,
			namesRunner: true,
		});
		for (const runner of runners) {
			expect({ name, runner, free: FREE_HOSTED.test(runner) }).toEqual({
				name,
				runner,
				free: true,
			});
		}
	}
});

test("workflows pin actions to a commit, start read-only and use no secrets", async () => {
	const names = await workflowNames();
	const files = [
		...names.map((name) => `.github/workflows/${name}`),
		BUN_ACTION,
	];
	for (const file of files) {
		const text = await read(file);
		const unpinned = [...text.matchAll(USES)]
			.map((match) => match[1] ?? "")
			.filter((action) => !PINNED_ACTION.test(action));
		expect({ file, unpinned }).toEqual({ file, unpinned: [] });
		expect({ file, secret: NEEDS_SECRET.test(text) }).toEqual({
			file,
			secret: false,
		});
	}
	for (const name of names) {
		const text = (await read(`.github/workflows/${name}`)).replaceAll(
			"\r\n",
			"\n"
		);
		expect({ name, readOnly: READ_ONLY_DEFAULT.test(text) }).toEqual({
			name,
			readOnly: true,
		});
	}
});

test("CodeQL runs one analysis at a time and never stops one", async () => {
	const text = await read(".github/workflows/codeql.yml");
	expect(text).toMatch(ONE_SCAN_AT_A_TIME);
	expect(text).toMatch(ONE_LANGUAGE_AT_A_TIME);
});

test("the setup action installs the pinned Bun version", async () => {
	const version = (await read(BUN_ACTION)).match(BUN_ACTION_PIN)?.[1];
	expect(version).toBe(pinned);
});

test("every workflow installs the pinned Bun version", async () => {
	for (const name of await workflowNames()) {
		const text = await read(`.github/workflows/${name}`);
		const setups = text.split("oven-sh/setup-bun").length - 1;
		const versions = [...text.matchAll(WORKFLOW_PIN)].map((match) => match[1]);
		// A setup step without a version would install the latest Bun.
		expect({ name, versions: versions.length }).toEqual({
			name,
			versions: setups,
		});
		for (const version of versions) {
			expect({ name, version }).toEqual({ name, version: pinned });
		}
	}
});

test("every Dockerfile builds on the pinned Bun image", async () => {
	const apps = await readdir(new URL("apps/", root));
	const folders = [...apps.map((app) => `apps/${app}`), "packages/scraper/job"];
	let images = 0;
	for (const folder of folders) {
		const text = await read(`${folder}/Dockerfile`).catch(() => null);
		if (text === null) {
			continue;
		}
		for (const match of text.matchAll(BUN_IMAGE)) {
			const tag = match[1] ?? "";
			expect({ folder, tag: tag.split("-")[0] }).toEqual({
				folder,
				tag: pinned,
			});
			images++;
		}
		expect(text).not.toMatch(UNTAGGED_BUN_IMAGE);
	}
	expect(images).toBeGreaterThan(0);
});

test("the deployed images run the deploy checks", async () => {
	for (const app of ["server", "web"]) {
		const text = await read(`apps/${app}/Dockerfile`);
		expect({ app, gated: text.includes(`verify.ts --image ${app}`) }).toEqual({
			app,
			gated: true,
		});
	}
});
