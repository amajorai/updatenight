import { type DiscoveryRunState, defaultDiscoveryNetwork } from "./discover.ts";
import {
	DEFAULT_GITHUB_STARS_LIMIT,
	type GithubStarsStats,
	MAX_GITHUB_STARS_LIMIT,
	runGithubStars,
} from "./github-stars.ts";
import {
	DEFAULT_GITHUB_WATCH_LIMIT,
	type GithubWatchStats,
	resyncChangedLibrary,
	runGithubWatch,
} from "./github-watch.ts";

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
export {
	DEFAULT_GITHUB_STARS_LIMIT,
	fetchGithubStars,
	type GithubStarsStats,
	MAX_GITHUB_STARS_LIMIT,
	runGithubStars,
} from "./github-stars.ts";
export { parseGithubRepoUrl, parseGithubTree } from "./github-tree.ts";
export {
	DEFAULT_GITHUB_WATCH_LIMIT,
	type GithubWatchStats,
	resyncChangedLibrary,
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
 * route. A changed component library is discovered again without AI. What
 * failed goes to the server log: the caller gets the counts only.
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
		log: (line) => console.log(line),
		onLibraryChanged: (library) =>
			resyncChangedLibrary(Entry, library, network, state, new Date()),
	});
}

/**
 * One star run against the configured database, for the API cron route.
 * Reads GitHub with the public-only token when it is set.
 */
export async function runGithubStarsJob(
	options: { limit?: number } = {}
): Promise<GithubStarsStats> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();
	const limit = Math.min(
		options.limit ?? DEFAULT_GITHUB_STARS_LIMIT,
		MAX_GITHUB_STARS_LIMIT
	);
	return runGithubStars(Entry, {
		limit,
		token: process.env.GITHUB_PUBLIC_TOKEN || undefined,
	});
}
