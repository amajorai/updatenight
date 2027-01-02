import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import type { CatalogStoreEntry } from "@updatenight/types/catalog-store";
import {
	addCatalogEntry,
	type CommandRunner,
	getCatalogStatus,
	publishCatalog,
	removeCatalogEntry,
	validateCatalogManifest,
} from "./catalog-store-cli.ts";

const directories: string[] = [];

async function createRoot(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "updatenight-catalog-cli-"));
	directories.push(root);
	return root;
}

function toolEntry(slug = "catalog-test"): CatalogStoreEntry {
	return {
		categories: ["developer-tools"],
		description: "A test catalog entry.",
		homepageUrl: "https://catalog-test.example",
		kind: "tool",
		name: "Catalog Test",
		pricing: "open-source",
		screenshots: [],
		slug,
		tagline: "A test catalog entry.",
		tags: [],
	};
}

async function writeManifest(
	root: string,
	entries = [toolEntry()],
): Promise<string> {
	const manifestPath = join(root, "catalog-store", "manifest.json");
	await mkdir(join(root, "catalog-store"), { recursive: true });
	await writeFile(
		manifestPath,
		JSON.stringify({ entries, schemaVersion: 1 }, null, 2),
		"utf8",
	);
	return manifestPath;
}

afterEach(async () => {
	for (const directory of directories.splice(0)) {
		await removeTempFolder(directory);
	}
});

describe("catalog authoring workflow", () => {
	it("creates a manifest, adds entries, and validates the resulting source", async () => {
		const root = await createRoot();
		const created = await addCatalogEntry(
			root,
			"catalog-store/manifest.json",
			toolEntry("first-entry"),
		);
		const updated = await addCatalogEntry(root, "catalog-store/manifest.json", {
			...toolEntry("second-entry"),
			name: "Second Entry",
		});
		const validated = await validateCatalogManifest(
			root,
			"catalog-store/manifest.json",
		);

		expect(created.entries).toHaveLength(1);
		expect(updated.entries.map((entry) => entry.slug)).toEqual([
			"first-entry",
			"second-entry",
		]);
		expect(validated.entries).toHaveLength(2);
	});

	it("refuses duplicate identities and protects parent component entries", async () => {
		const root = await createRoot();
		const manifestPath = await writeManifest(root);
		await expect(
			addCatalogEntry(root, manifestPath, toolEntry()),
		).rejects.toThrow("duplicates");

		const componentManifest = join(root, "components.json");
		const library: CatalogStoreEntry = {
			...toolEntry("test-library"),
			kind: "component-library",
			name: "Test Library",
		};
		const component: CatalogStoreEntry = {
			...toolEntry("test-library-button"),
			componentLibrarySlug: "test-library",
			componentSlug: "button",
			kind: "component",
			name: "Button",
		};
		await writeFile(
			componentManifest,
			JSON.stringify({ entries: [library, component], schemaVersion: 1 }),
			"utf8",
		);
		await expect(
			removeCatalogEntry(
				root,
				componentManifest,
				"component-library",
				"test-library",
			),
		).rejects.toThrow("component library that is not in the manifest");
	});

	it("reports manifest entry counts and Git changes", async () => {
		const root = await createRoot();
		const manifestPath = await writeManifest(root);
		const runner: CommandRunner = async () => ({
			exitCode: 0,
			stderr: "",
			stdout: " M catalog-store/manifest.json\n",
		});
		const status = await getCatalogStatus(root, manifestPath, runner);

		expect(status.entryCount).toBe(1);
		expect(status.counts.tool).toBe(1);
		expect(status.gitChanges).toEqual(["M catalog-store/manifest.json"]);
	});

	it("prints a no-write publish plan when dry-run is requested", async () => {
		const root = await createRoot();
		const manifestPath = await writeManifest(root);
		let runnerCalls = 0;
		const runner: CommandRunner = async () => {
			runnerCalls += 1;
			return { exitCode: 0, stderr: "", stdout: "" };
		};
		const result = await publishCatalog({
			cwd: root,
			draft: true,
			dryRun: true,
			manifestPath,
			runner,
		});

		expect(runnerCalls).toBe(0);
		expect(result.branch).toMatch(/^catalog\/update-[a-f0-9]{10}$/);
		expect(result.commands).toContain(`git add -- ${manifestPath}`);
	});

	it("publishes only the manifest and opens a draft pull request", async () => {
		const root = await createRoot();
		const manifestPath = await writeManifest(root);
		const calls: Array<{ args: readonly string[]; program: string }> = [];
		const runner: CommandRunner = async (program, args) => {
			calls.push({ args, program });
			if (program === "git" && args[0] === "rev-parse") {
				return { exitCode: 0, stderr: "", stdout: root };
			}
			if (program === "git" && args[0] === "remote") {
				return {
					exitCode: 0,
					stderr: "",
					stdout: "git@github.com:alice/updatenight.git",
				};
			}
			if (program === "gh" && args[0] === "repo") {
				if (args.includes("nameWithOwner,parent")) {
					return {
						exitCode: 0,
						stderr: "",
						stdout: JSON.stringify({
							nameWithOwner: "alice/updatenight",
							parent: { nameWithOwner: "updatenighthq/updatenight" },
						}),
					};
				}
				return {
					exitCode: 0,
					stderr: "",
					stdout: JSON.stringify({ defaultBranchRef: { name: "main" } }),
				};
			}
			if (program === "git" && args[0] === "status") {
				return {
					exitCode: 0,
					stderr: "",
					stdout: " M catalog-store/manifest.json",
				};
			}
			if (
				program === "git" &&
				args[0] === "branch" &&
				args[1] === "--show-current"
			) {
				return { exitCode: 0, stderr: "", stdout: "main" };
			}
			if (program === "gh" && args[0] === "pr") {
				return {
					exitCode: 0,
					stderr: "",
					stdout: "https://github.com/updatenighthq/updatenight/pull/42\n",
				};
			}
			return { exitCode: 0, stderr: "", stdout: "" };
		};

		const result = await publishCatalog({
			cwd: root,
			draft: true,
			dryRun: false,
			manifestPath,
			runner,
		});
		const pullRequestCall = calls.find(
			(call) => call.program === "gh" && call.args[0] === "pr",
		);

		expect(result.pullRequestUrl).toBe(
			"https://github.com/updatenighthq/updatenight/pull/42",
		);
		expect(
			calls.some((call) => call.args.includes("catalog-store/manifest.json")),
		).toBe(true);
		expect(pullRequestCall?.args).toContain(
			`alice:catalog/update-${result.branch.split("update-")[1]}`,
		);
		expect(pullRequestCall?.args).toContain("--draft");
	});

	it("refuses to push catalog changes to an unrelated GitHub repository", async () => {
		const root = await createRoot();
		const manifestPath = await writeManifest(root);
		const calls: string[] = [];
		const runner: CommandRunner = async (program, args) => {
			calls.push(`${program} ${args.join(" ")}`);
			if (program === "git" && args[0] === "rev-parse") {
				return { exitCode: 0, stderr: "", stdout: root };
			}
			if (program === "git" && args[0] === "remote") {
				return {
					exitCode: 0,
					stderr: "",
					stdout: "git@github.com:team/unrelated.git",
				};
			}
			if (program === "gh" && args[0] === "repo") {
				return {
					exitCode: 0,
					stderr: "",
					stdout: JSON.stringify({
						nameWithOwner: "team/unrelated",
						parent: null,
					}),
				};
			}
			return { exitCode: 0, stderr: "", stdout: "" };
		};

		await expect(
			publishCatalog({
				cwd: root,
				draft: false,
				dryRun: false,
				manifestPath,
				runner,
			}),
		).rejects.toThrow("is not updatenighthq/updatenight or one of its forks");
		expect(calls.some((call) => call.includes("git switch"))).toBe(false);
		expect(calls.some((call) => call.includes("git push"))).toBe(false);
	});
});
