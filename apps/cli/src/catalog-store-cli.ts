import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import {
	type CatalogStoreEntry,
	type CatalogStoreManifest,
	parseCatalogStoreManifest,
} from "@updatenight/types/catalog-store";

const DEFAULT_GITHUB_REPOSITORY = "updatenighthq/updatenight";
const DEFAULT_BRANCH = "master";

export interface CommandResult {
	exitCode: number;
	stderr: string;
	stdout: string;
}

export type CommandRunner = (
	program: string,
	args: readonly string[],
	cwd: string,
) => Promise<CommandResult>;

export interface CatalogPublishOptions {
	cwd: string;
	draft: boolean;
	dryRun: boolean;
	manifestPath: string;
	runner?: CommandRunner;
	title?: string;
}

export interface CatalogPublishResult {
	branch: string;
	commands: string[];
	pullRequestUrl?: string;
	title: string;
}

function resolveManifestPath(cwd: string, manifestPath: string): string {
	return resolve(cwd, manifestPath);
}

async function readManifest(
	manifestPath: string,
): Promise<CatalogStoreManifest> {
	let content: string;
	try {
		content = await readFile(manifestPath, "utf8");
	} catch (error) {
		throw new Error(`Could not read catalog manifest at ${manifestPath}.`, {
			cause: error,
		});
	}
	let value: unknown;
	try {
		value = JSON.parse(content);
	} catch (error) {
		throw new Error(`Catalog manifest at ${manifestPath} is not valid JSON.`, {
			cause: error,
		});
	}
	return parseCatalogStoreManifest(value);
}

async function writeManifest(
	manifestPath: string,
	manifest: CatalogStoreManifest,
): Promise<void> {
	const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`;
	await mkdir(dirname(manifestPath), { recursive: true });
	try {
		await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, {
			encoding: "utf8",
			flag: "wx",
		});
		await rename(temporaryPath, manifestPath);
	} catch (error) {
		await unlink(temporaryPath).catch(() => undefined);
		throw new Error(`Could not update catalog manifest at ${manifestPath}.`, {
			cause: error,
		});
	}
}

export async function validateCatalogManifest(
	cwd: string,
	manifestPath: string,
): Promise<CatalogStoreManifest> {
	return readManifest(resolveManifestPath(cwd, manifestPath));
}

export async function addCatalogEntry(
	cwd: string,
	manifestPath: string,
	entry: CatalogStoreEntry,
): Promise<CatalogStoreManifest> {
	const absolutePath = resolveManifestPath(cwd, manifestPath);
	let currentEntries: CatalogStoreEntry[] = [];
	try {
		currentEntries = (await readManifest(absolutePath)).entries;
	} catch (error) {
		if (
			error instanceof Error &&
			error.cause instanceof Error &&
			"code" in error.cause &&
			error.cause.code === "ENOENT"
		) {
			currentEntries = [];
		} else {
			throw error;
		}
	}
	const nextManifest = parseCatalogStoreManifest({
		entries: [...currentEntries, entry],
		schemaVersion: 1,
	});
	await writeManifest(absolutePath, nextManifest);
	return nextManifest;
}

export async function removeCatalogEntry(
	cwd: string,
	manifestPath: string,
	kind: CatalogStoreEntry["kind"],
	slug: string,
): Promise<CatalogStoreManifest> {
	const absolutePath = resolveManifestPath(cwd, manifestPath);
	const manifest = await readManifest(absolutePath);
	const nextEntries = manifest.entries.filter(
		(entry) => !(entry.kind === kind && entry.slug === slug),
	);
	if (nextEntries.length === manifest.entries.length) {
		throw new Error(`Catalog entry ${kind}/${slug} was not found.`);
	}
	const nextManifest = parseCatalogStoreManifest({
		entries: nextEntries,
		schemaVersion: manifest.schemaVersion,
	});
	await writeManifest(absolutePath, nextManifest);
	return nextManifest;
}

export interface CatalogStatus {
	counts: Record<string, number>;
	entryCount: number;
	gitChanges: string[];
}

export async function getCatalogStatus(
	cwd: string,
	manifestPath: string,
	runner: CommandRunner = runCommand,
): Promise<CatalogStatus> {
	const absolutePath = resolveManifestPath(cwd, manifestPath);
	const manifest = await readManifest(absolutePath);
	const pathFromCwd = relative(cwd, absolutePath);
	const result = await runner(
		"git",
		["status", "--short", "--", pathFromCwd],
		cwd,
	);
	const counts: Record<string, number> = {};
	for (const entry of manifest.entries) {
		counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
	}
	return {
		counts,
		entryCount: manifest.entries.length,
		gitChanges: result.stdout
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseGitHubRemote(remoteUrl: string): {
	owner: string;
	repository: string;
} {
	const sshMatch = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/.exec(
		remoteUrl,
	);
	if (sshMatch?.[1] && sshMatch[2]) {
		return { owner: sshMatch[1], repository: sshMatch[2] };
	}
	let url: URL;
	try {
		url = new URL(remoteUrl);
	} catch {
		throw new Error("The origin remote must point to a GitHub repository.");
	}
	if (
		(url.protocol !== "https:" && url.protocol !== "ssh:") ||
		url.hostname.toLowerCase() !== "github.com"
	) {
		throw new Error("The origin remote must point to a GitHub repository.");
	}
	const segments = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
	const owner = segments[0];
	const repository = segments[1]?.replace(/\.git$/, "");
	if (!owner || !repository) {
		throw new Error(
			"The origin remote must include a GitHub owner and repository.",
		);
	}
	return { owner, repository };
}

function assertInsideRepository(
	repositoryRoot: string,
	targetPath: string,
): string {
	const pathFromRoot = relative(repositoryRoot, targetPath);
	if (
		!pathFromRoot ||
		pathFromRoot === ".." ||
		pathFromRoot.startsWith(`..${sep}`) ||
		isAbsolute(pathFromRoot)
	) {
		throw new Error("The catalog manifest must be inside the Git repository.");
	}
	return pathFromRoot.split(sep).join("/");
}

export async function publishCatalog(
	options: CatalogPublishOptions,
): Promise<CatalogPublishResult> {
	const absolutePath = resolveManifestPath(options.cwd, options.manifestPath);
	const manifest = await readManifest(absolutePath);
	if (manifest.entries.length === 0) {
		throw new Error("The catalog manifest has no entries to publish.");
	}
	const content = await readFile(absolutePath, "utf8");
	const contentHash = createHash("sha256")
		.update(content)
		.digest("hex")
		.slice(0, 10);
	const branch = `catalog/update-${contentHash}`;
	const title = options.title ?? "Catalog: update entries";
	const body = [
		"This pull request updates the Update Night catalog source manifest.",
		"",
		"The catalog validation workflow checks the schema and synchronization tests before merge.",
	].join("\n");
	const commands = [
		`git switch -c ${branch}`,
		`git add -- ${options.manifestPath}`,
		`git commit --only --message ${JSON.stringify(title)} -- ${options.manifestPath}`,
		`git push --set-upstream origin ${branch}`,
		`gh pr create --repo ${DEFAULT_GITHUB_REPOSITORY} --base <default-branch> --head <origin-owner>:${branch}${options.draft ? " --draft" : ""}`,
	];
	if (options.dryRun) {
		return { branch, commands, title };
	}
	const runner = options.runner ?? runCommand;
	const repositoryRoot = (
		await runner("git", ["rev-parse", "--show-toplevel"], options.cwd)
	).stdout.trim();
	if (!repositoryRoot) {
		throw new Error("Could not locate the Git repository root.");
	}
	const manifestRelativePath = assertInsideRepository(
		repositoryRoot,
		absolutePath,
	);
	const remoteUrl = (
		await runner("git", ["remote", "get-url", "origin"], repositoryRoot)
	).stdout.trim();
	const { owner, repository } = parseGitHubRemote(remoteUrl);
	await runner(
		"gh",
		["auth", "status", "--hostname", "github.com"],
		repositoryRoot,
	);
	const originInfo = await runner(
		"gh",
		[
			"repo",
			"view",
			`${owner}/${repository}`,
			"--json",
			"nameWithOwner,parent",
		],
		repositoryRoot,
	);
	let originBelongsToCatalog = false;
	try {
		const originValue: unknown = JSON.parse(originInfo.stdout);
		if (isRecord(originValue)) {
			const originRecord = originValue;
			const remoteName = originRecord.nameWithOwner;
			const parentName = isRecord(originRecord.parent)
				? originRecord.parent.nameWithOwner
				: undefined;
			originBelongsToCatalog =
				(typeof remoteName === "string" &&
					remoteName.toLowerCase() === DEFAULT_GITHUB_REPOSITORY) ||
				(typeof parentName === "string" &&
					parentName.toLowerCase() === DEFAULT_GITHUB_REPOSITORY);
		}
	} catch {
		throw new Error(
			`Could not verify origin ${owner}/${repository} is a catalog repository.`,
		);
	}
	if (!originBelongsToCatalog) {
		throw new Error(
			`Origin ${owner}/${repository} is not ${DEFAULT_GITHUB_REPOSITORY} or one of its forks.`,
		);
	}
	const repoInfo = await runner(
		"gh",
		["repo", "view", DEFAULT_GITHUB_REPOSITORY, "--json", "defaultBranchRef"],
		repositoryRoot,
	);
	let baseBranch = DEFAULT_BRANCH;
	try {
		const repoValue: unknown = JSON.parse(repoInfo.stdout);
		if (
			typeof repoValue === "object" &&
			repoValue !== null &&
			"defaultBranchRef" in repoValue &&
			typeof repoValue.defaultBranchRef === "object" &&
			repoValue.defaultBranchRef !== null &&
			"name" in repoValue.defaultBranchRef &&
			typeof repoValue.defaultBranchRef.name === "string"
		) {
			baseBranch = repoValue.defaultBranchRef.name;
		}
	} catch {
		throw new Error(
			`Could not read the default branch for ${DEFAULT_GITHUB_REPOSITORY}.`,
		);
	}
	const changes = await runner(
		"git",
		["status", "--porcelain", "--", manifestRelativePath],
		repositoryRoot,
	);
	if (!changes.stdout.trim()) {
		throw new Error("The catalog manifest has no changes to publish.");
	}
	const currentBranch = (
		await runner("git", ["branch", "--show-current"], repositoryRoot)
	).stdout.trim();
	if (currentBranch !== branch) {
		const existingBranch = await runner(
			"git",
			["branch", "--list", branch],
			repositoryRoot,
		);
		if (existingBranch.stdout.trim()) {
			throw new Error(
				`Branch ${branch} already exists. Switch to it and retry catalog publish.`,
			);
		}
		await runner("git", ["switch", "-c", branch], repositoryRoot);
	}
	await runner("git", ["add", "--", manifestRelativePath], repositoryRoot);
	await runner(
		"git",
		["commit", "--only", "--message", title, "--", manifestRelativePath],
		repositoryRoot,
	);
	await runner(
		"git",
		["push", "--set-upstream", "origin", branch],
		repositoryRoot,
	);
	const pullRequest = await runner(
		"gh",
		[
			"pr",
			"create",
			"--repo",
			DEFAULT_GITHUB_REPOSITORY,
			"--base",
			baseBranch,
			"--head",
			`${owner}:${branch}`,
			"--title",
			title,
			"--body",
			body,
			...(options.draft ? ["--draft"] : []),
		],
		repositoryRoot,
	);
	return {
		branch,
		commands,
		pullRequestUrl: pullRequest.stdout.trim(),
		title,
	};
}

export const runCommand: CommandRunner = async (program, args, cwd) => {
	const child = Bun.spawn([program, ...args], {
		cwd,
		stderr: "pipe",
		stdout: "pipe",
	});
	const [exitCode, stdout, stderr] = await Promise.all([
		child.exited,
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
	]);
	const result = { exitCode, stderr, stdout };
	if (exitCode !== 0) {
		throw new Error(
			`${program} ${args.join(" ")} failed${stderr.trim() ? `: ${stderr.trim()}` : ` with exit code ${exitCode}`}`,
		);
	}
	return result;
};
