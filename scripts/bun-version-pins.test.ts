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
const SELF_HOSTED = /self-hosted/;
const BUN_IMAGE = /^FROM\s+oven\/bun:(\S+)/gm;
const UNTAGGED_BUN_IMAGE = /^FROM\s+oven\/bun(\s|$)/m;

// The repository has no workflows today. The directory may be missing.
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

// GitHub bills hosted runners (ubuntu-latest, macos-latest, windows-latest and
// the like) for a private repository, and the owner does not pay for them.
// Checks and builds run on the deploy host: see scripts/verify.ts and the
// Dockerfiles. A workflow is allowed only on a runner the owner hosts.
test("no workflow runs on a GitHub-hosted runner", async () => {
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
			expect({ name, runner, selfHosted: SELF_HOSTED.test(runner) }).toEqual({
				name,
				runner,
				selfHosted: true,
			});
		}
	}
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
	let images = 0;
	for (const app of apps) {
		const text = await read(`apps/${app}/Dockerfile`).catch(() => null);
		if (text === null) {
			continue;
		}
		for (const match of text.matchAll(BUN_IMAGE)) {
			const tag = match[1] ?? "";
			expect({ app, tag: tag.split("-")[0] }).toEqual({ app, tag: pinned });
			images++;
		}
		expect(text).not.toMatch(UNTAGGED_BUN_IMAGE);
	}
	expect(images).toBeGreaterThan(0);
});

test("the deployed images run the deploy checks", async () => {
	for (const app of ["server", "web", "fumadocs"]) {
		const text = await read(`apps/${app}/Dockerfile`);
		expect({ app, gated: text.includes(`verify.ts --image ${app}`) }).toEqual({
			app,
			gated: true,
		});
	}
});
