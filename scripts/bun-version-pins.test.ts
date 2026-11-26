import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";

// The lockfile is written by the Bun version in `packageManager`. A workflow
// or image on another version can fail `bun install --frozen-lockfile` or
// resolve differently, and the workflow test job gates the deploy.

const root = new URL("../", import.meta.url);
const read = (path: string) => readFile(new URL(path, root), "utf8");

const manifest = JSON.parse(await read("package.json")) as {
	packageManager?: string;
};
const pinned = manifest.packageManager?.replace("bun@", "") ?? "";

const EXACT_BUN = /^bun@\d+\.\d+\.\d+$/;
const WORKFLOW_PIN = /bun-version:\s*["']?([^\s"']+)/g;
const BUN_IMAGE = /^FROM\s+oven\/bun:(\S+)/gm;
const UNTAGGED_BUN_IMAGE = /^FROM\s+oven\/bun(\s|$)/m;

test("packageManager pins an exact Bun version", () => {
	expect(manifest.packageManager).toMatch(EXACT_BUN);
});

test("every workflow installs the pinned Bun version", async () => {
	const workflows = (await readdir(new URL(".github/workflows/", root))).filter(
		(name) => name.endsWith(".yml") || name.endsWith(".yaml")
	);
	let pins = 0;
	for (const name of workflows) {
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
			pins++;
		}
	}
	expect(pins).toBeGreaterThan(0);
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
