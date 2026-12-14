/**
 * The Git commit a build was made from, read at build time (Node and Bun
 * only, never in a browser bundle). Used by apps/web/next.config.ts and by
 * scripts/build-version.ts for the API image, so /version.json, the API's
 * /version, the footer and every log line name the same commit.
 *
 * Order: a commit passed by the builder (UN_GIT_SHA, GIT_SHA, SOURCE_COMMIT,
 * COMMIT_SHA, GITHUB_SHA), else the checkout's own .git (HEAD, then the
 * branch file or packed-refs; no git binary needed, so it works in the
 * oven/bun build image). null when neither is there.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A HEAD that points at a branch: "ref: refs/heads/main". */
const HEAD_REF = /^ref: (refs\/[\w./-]+)$/;

const SHA = /^[0-9a-f]{40}$/i;
const ENV_NAMES = [
	"UN_GIT_SHA",
	"GIT_SHA",
	"SOURCE_COMMIT",
	"COMMIT_SHA",
	"GITHUB_SHA",
] as const;

function readText(path: string): string | null {
	try {
		return existsSync(path) ? readFileSync(path, "utf8") : null;
	} catch {
		return null;
	}
}

/** The commit a ref names in packed-refs, or null. */
function packedRef(gitDir: string, ref: string): string | null {
	const packed = readText(join(gitDir, "packed-refs"));
	if (!packed) {
		return null;
	}
	for (const line of packed.split("\n")) {
		const [sha, name] = line.trim().split(" ");
		if (name === ref && sha && SHA.test(sha)) {
			return sha.toLowerCase();
		}
	}
	return null;
}

/** The commit checked out in `root`/.git, or null. */
export function gitShaFromCheckout(root: string): string | null {
	const gitDir = join(root, ".git");
	const head = readText(join(gitDir, "HEAD"))?.trim();
	if (!head) {
		return null;
	}
	if (SHA.test(head)) {
		return head.toLowerCase();
	}
	const ref = HEAD_REF.exec(head)?.[1];
	if (!ref || ref.includes("..")) {
		return null;
	}
	const loose = readText(join(gitDir, ref))?.trim();
	if (loose && SHA.test(loose)) {
		return loose.toLowerCase();
	}
	return packedRef(gitDir, ref);
}

/** The commit of this build, or null when it can not be told. */
export function buildGitSha(
	root: string,
	env: Record<string, string | undefined> = process.env
): string | null {
	for (const name of ENV_NAMES) {
		const value = env[name]?.trim();
		if (value && SHA.test(value)) {
			return value.toLowerCase();
		}
	}
	return gitShaFromCheckout(root);
}

/** The short form people quote: the first 7 characters. */
export function shortSha(sha: string | null | undefined): string | null {
	return sha ? sha.slice(0, 7) : null;
}
