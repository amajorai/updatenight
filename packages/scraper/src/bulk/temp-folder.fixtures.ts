// The same rule as removeTempFolder in @updatenight/config (testing/temp-folder),
// kept here because @updatenight/scraper does not depend on that package on
// master and adding it would change the lockfile. It deletes a temp folder that
// a test made, and refuses (throws, deletes nothing) when the path is empty,
// not inside the system temp folder, or the current folder or one of its
// parents. A hook that times out can leave its folder variable as "", and
// Bun treats rm("") as the current folder.
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";

function isSameOrInside(parent: string, child: string): boolean {
	const rel = relative(parent, child);
	return !(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel));
}

export async function removeTempFolder(path: string): Promise<void> {
	const target = resolve(path);
	const temp = resolve(tmpdir());
	if (
		path.trim() === "" ||
		target === temp ||
		!isSameOrInside(temp, target) ||
		isSameOrInside(target, process.cwd())
	) {
		throw new Error(`Refusing to delete ${JSON.stringify(path)}.`);
	}
	await rm(target, { recursive: true, force: true });
}
