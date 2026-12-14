/**
 * The build of this server: the Git commit it was built from. tsdown writes
 * it into the bundle (tsdown.config.ts, __UN_GIT_SHA__); a commit passed in
 * the environment (UN_GIT_SHA and the like) or the checkout's .git count too,
 * so `bun run dev` names its commit as well. Served at GET /version, sent in
 * the X-App-Version header, and written on every log line.
 */
import { fileURLToPath } from "node:url";
import { buildGitSha, shortSha } from "@updatenight/config/build-version";

declare const __UN_GIT_SHA__: string | undefined;

/** The commit tsdown wrote into the bundle, or null outside a build. */
function bundledSha(): string | null {
	try {
		return typeof __UN_GIT_SHA__ === "string" && __UN_GIT_SHA__
			? __UN_GIT_SHA__
			: null;
	} catch {
		return null;
	}
}

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** The full commit id, or null when the build could not tell. */
export const SERVER_COMMIT: string | null =
	bundledSha() ?? buildGitSha(REPO_ROOT);

/** The short commit id people quote, "dev" when unknown. */
export const SERVER_VERSION: string = shortSha(SERVER_COMMIT) ?? "dev";

/** The answer of GET /version. */
export function versionBody() {
	return {
		service: "api",
		version: SERVER_VERSION,
		commit: SERVER_COMMIT,
	};
}
