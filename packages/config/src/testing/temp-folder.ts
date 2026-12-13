// Removes a temp folder that a test or script made, and nothing else.
//
// A hook that times out can leave its folder variable as "", and some runtimes
// treat rm("") as the current folder. Every recursive delete of a temp folder
// goes through here, so such a path is refused before anything is deleted.
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";

export class UnsafeTempFolderError extends Error {
	constructor(path: string, reason: string) {
		super(`Refusing to delete ${JSON.stringify(path)}: ${reason}.`);
		this.name = "UnsafeTempFolderError";
	}
}

// True when `child` is `parent` itself or lies inside it.
function isSameOrInside(parent: string, child: string): boolean {
	const rel = relative(parent, child);
	return (
		rel === "" ||
		!(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
	);
}

// The absolute form of `path` when it is safe to delete, else it throws.
// Safe means not empty, strictly inside the system temp folder, and neither the
// current folder nor one of its parents.
export function checkTempFolder(path: string | undefined): string {
	if (typeof path !== "string" || path.trim() === "") {
		throw new UnsafeTempFolderError(String(path ?? ""), "the path is empty");
	}
	const target = resolve(path);
	const temp = resolve(tmpdir());
	if (target === temp || !isSameOrInside(temp, target)) {
		throw new UnsafeTempFolderError(path, "it is not inside the temp folder");
	}
	if (isSameOrInside(target, process.cwd())) {
		throw new UnsafeTempFolderError(
			path,
			"it is the current folder or one of its parents"
		);
	}
	return target;
}

// Deletes the temp folder at `path` with everything in it; throws and deletes
// nothing when checkTempFolder refuses the path.
export async function removeTempFolder(
	path: string | undefined
): Promise<void> {
	await rm(checkTempFolder(path), { recursive: true, force: true });
}
