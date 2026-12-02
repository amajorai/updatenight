import { type DiscoveryRunState, defaultDiscoveryNetwork } from "./discover.ts";
import {
	DEFAULT_GITHUB_WATCH_LIMIT,
	type GithubWatchStats,
	runGithubWatch,
} from "./github-watch.ts";
import { syncOneLibrary } from "./run.ts";

export {
	allowSiteRedirect,
	type DiscoveredComponent,
	type DiscoveryNetwork,
	type DiscoveryResult,
	defaultDiscoveryNetwork,
	discoverLibraryComponents,
	type EnrichedComponent,
	enrichComponents,
} from "./discover.ts";
export { fetchGithubHead, parseFirstRef } from "./github-refs.ts";
export { parseGithubRepoUrl, parseGithubTree } from "./github-tree.ts";
export {
	DEFAULT_GITHUB_WATCH_LIMIT,
	type GithubWatchStats,
	runGithubWatch,
} from "./github-watch.ts";
export { parseShadcnRegistry, registryCandidateUrls } from "./registry.ts";
export { cleanTagline, decideComponentStatus } from "./rules.ts";
export {
	type DiscoveryRunResult,
	runComponentDiscovery,
	syncOneLibrary,
} from "./run.ts";
export { componentPagesFromUrls, parseSitemap } from "./sitemap.ts";
export {
	type LegacyLinkResult,
	type LibraryRow,
	linkLegacyComponents,
	matchLegacyComponent,
	syncLibraryComponents,
} from "./sync.ts";

/** The most entries one cron call may check. */
export const MAX_GITHUB_WATCH_LIMIT = 200;

/**
 * One GitHub watch run against the configured database, for the API cron
 * route. A changed component library is discovered again without AI.
 */
export async function runGithubWatchJob(
	options: { limit?: number } = {}
): Promise<GithubWatchStats> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const network = defaultDiscoveryNetwork(
		process.env.GITHUB_PUBLIC_TOKEN || undefined
	);
	const state: DiscoveryRunState = {};
	const limit = Math.min(
		options.limit ?? DEFAULT_GITHUB_WATCH_LIMIT,
		MAX_GITHUB_WATCH_LIMIT
	);
	return runGithubWatch(Entry, {
		limit,
		onLibraryChanged: async (library) => {
			await syncOneLibrary(Entry, library, network, state, {
				now: new Date(),
				ref: "github-watch",
			});
		},
	});
}
