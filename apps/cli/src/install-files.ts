import { randomUUID } from "node:crypto";
import {
	lstat,
	mkdir,
	open,
	readFile,
	realpath,
	rename,
	unlink,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
	type InstallFileBundle,
	parseCatalogStoreInstallFiles,
} from "@updatenight/types/catalog-store";
import type { CatalogApi, GetEntryOptions } from "./api.ts";

export interface InstallFilesOptions {
	api: CatalogApi;
	directory: string;
	entry: GetEntryOptions;
	force?: boolean;
	dryRun?: boolean;
}

export interface InstallFilesResult {
	directory: string;
	files: Array<{ path: string; status: "written" | "unchanged" }>;
	integrationPlan?: string;
}

function missingFile(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readExistingFile(path: string): Promise<string | undefined> {
	try {
		const stats = await lstat(path);
		if (stats.isSymbolicLink() || !stats.isFile()) {
			throw new Error(`Refusing to replace a non-regular file at ${path}.`);
		}
		return await readFile(path, "utf8");
	} catch (error) {
		if (missingFile(error)) {
			return;
		}
		throw error;
	}
}

async function assertDirectoryIsSafe(path: string): Promise<void> {
	try {
		const stats = await lstat(path);
		if (stats.isSymbolicLink() || !stats.isDirectory()) {
			throw new Error(
				`Refusing to write through a non-directory path at ${path}.`,
			);
		}
	} catch (error) {
		if (!missingFile(error)) {
			throw error;
		}
	}
}

async function createSafeDirectories(
	root: string,
	directory: string,
): Promise<void> {
	const pathFromRoot = relative(root, directory);
	if (
		pathFromRoot === ".." ||
		pathFromRoot.startsWith(`..${sep}`) ||
		isAbsolute(pathFromRoot)
	) {
		throw new Error(
			"Install file paths must stay inside the selected directory.",
		);
	}
	let current = root;
	for (const segment of pathFromRoot.split(sep).filter(Boolean)) {
		current = join(current, segment);
		try {
			await mkdir(current);
		} catch (error) {
			if (
				!(error instanceof Error && "code" in error && error.code === "EEXIST")
			) {
				throw error;
			}
		}
		await assertDirectoryIsSafe(current);
	}
}

async function writeAtomically(path: string, content: string): Promise<void> {
	const temporaryPath = `${path}.${randomUUID()}.tmp`;
	try {
		const file = await open(temporaryPath, "wx", 0o644);
		try {
			await file.writeFile(content, "utf8");
			await file.sync();
		} finally {
			await file.close();
		}
		await rename(temporaryPath, path);
	} catch (error) {
		await unlink(temporaryPath).catch(() => undefined);
		throw new Error(`Could not install file at ${path}.`, { cause: error });
	}
}

/**
 * The real path of the selected directory, made when it is not there yet. A
 * dry run changes nothing on disk, so it only names a missing directory.
 */
async function openInstallDirectory(
	directory: string,
	dryRun: boolean,
): Promise<string> {
	const requested = resolve(directory);
	if (!dryRun) {
		await mkdir(requested, { recursive: true });
	}
	let real: string;
	try {
		real = await realpath(requested);
	} catch (error) {
		if (dryRun && missingFile(error)) {
			return requested;
		}
		throw error;
	}
	await assertDirectoryIsSafe(requested);
	return real;
}

export async function writeInstallFileBundle(
	bundleInput: unknown,
	directory: string,
	options: { force?: boolean; dryRun?: boolean } = {},
): Promise<InstallFilesResult> {
	const bundle: InstallFileBundle = parseCatalogStoreInstallFiles(bundleInput);
	const realDirectory = await openInstallDirectory(
		directory,
		options.dryRun === true,
	);
	const preparedFiles = bundle.files.map((file) => {
		const absolutePath = resolve(realDirectory, file.path);
		const pathFromRoot = relative(realDirectory, absolutePath);
		if (
			!pathFromRoot ||
			pathFromRoot === ".." ||
			pathFromRoot.startsWith(`..${sep}`) ||
			isAbsolute(pathFromRoot)
		) {
			throw new Error(
				`Install path escapes the selected directory: ${file.path}`,
			);
		}
		return { ...file, absolutePath, directory: dirname(absolutePath) };
	});

	for (const file of preparedFiles) {
		let currentDirectory = realDirectory;
		const directoryPath = relative(realDirectory, file.directory);
		for (const segment of directoryPath.split(sep).filter(Boolean)) {
			currentDirectory = join(currentDirectory, segment);
			await assertDirectoryIsSafe(currentDirectory);
		}
		const existing = await readExistingFile(file.absolutePath);
		if (existing !== undefined && existing !== file.content && !options.force) {
			throw new Error(
				`File already exists with different content: ${file.path}. Use --force to replace it.`,
			);
		}
	}

	const results: InstallFilesResult["files"] = [];
	for (const file of preparedFiles) {
		const existing = await readExistingFile(file.absolutePath);
		if (existing === file.content) {
			results.push({ path: file.path, status: "unchanged" });
			continue;
		}
		if (options.dryRun) {
			results.push({ path: file.path, status: "written" });
			continue;
		}
		await createSafeDirectories(realDirectory, file.directory);
		await writeAtomically(file.absolutePath, file.content);
		results.push({ path: file.path, status: "written" });
	}

	return {
		directory: realDirectory,
		files: results,
		...(bundle.integrationPlan === undefined
			? {}
			: { integrationPlan: bundle.integrationPlan }),
	};
}

export async function installEntryFiles(
	options: InstallFilesOptions,
): Promise<InstallFilesResult> {
	const bundle = await options.api.getEntryFiles(options.entry);
	return writeInstallFileBundle(bundle, options.directory, {
		dryRun: options.dryRun,
		force: options.force,
	});
}
