import { parseGithubRepoUrl } from "./github-tree.ts";
import { toComponentSlug } from "./names.ts";
import { siteHost } from "./sitemap.ts";
import {
	type EntryModel,
	isDuplicateKey,
	LIBRARY_FIELDS,
	type LibraryRow,
	type Row,
} from "./sync-rows.ts";

const TRAILING_SLASHES_RE = /\/+$/;

// ---------------------------------------------------------------------------
// Linking component entries that have no library yet
// ---------------------------------------------------------------------------

/** Hosts that many unrelated projects share: never a match by site alone. */
const SHARED_HOSTS = new Set([
	"bitbucket.org",
	"codepen.io",
	"codesandbox.io",
	"dev.to",
	"discord.com",
	"discord.gg",
	"github.com",
	"github.io",
	"gitlab.com",
	"huggingface.co",
	"jsr.io",
	"linkedin.com",
	"medium.com",
	"npmjs.com",
	"producthunt.com",
	"reddit.com",
	"stackblitz.com",
	"t.me",
	"twitter.com",
	"vercel.app",
	"x.com",
	"youtube.com",
]);

function parseUrl(value: string | undefined): URL | undefined {
	if (!value) {
		return;
	}
	try {
		return new URL(value);
	} catch {
		return;
	}
}

function repoKey(value: string | undefined): string | undefined {
	const ref = parseGithubRepoUrl(value);
	return ref ? `${ref.owner}/${ref.repo}`.toLowerCase() : undefined;
}

function siteKey(url: URL | undefined): string | undefined {
	if (!url || url.protocol !== "https:") {
		return;
	}
	const host = siteHost(url.hostname);
	return SHARED_HOSTS.has(host) ? undefined : host;
}

export interface LegacyComponentRow {
	_id: unknown;
	componentSlug?: string;
	docsUrl?: string;
	homepageUrl: string;
	name: string;
	repoUrl?: string;
}

export interface LegacyMatch {
	library: LibraryRow;
	slug: string;
}

function pathPrefixLength(
	libraryUrl: URL | undefined,
	componentUrl: URL
): number {
	if (!libraryUrl) {
		return 0;
	}
	const prefix = libraryUrl.pathname.replace(TRAILING_SLASHES_RE, "");
	const path = componentUrl.pathname;
	return prefix === "" || path === prefix || path.startsWith(`${prefix}/`)
		? prefix.length
		: -1;
}

function slugFromUrl(
	componentUrl: URL,
	library: LibraryRow
): string | undefined {
	const libraryPaths = [library.homepageUrl, library.docsUrl]
		.map((value) => parseUrl(value)?.pathname.replace(TRAILING_SLASHES_RE, ""))
		.filter((path): path is string => path !== undefined);
	const path = componentUrl.pathname.replace(TRAILING_SLASHES_RE, "");
	if (!path || libraryPaths.includes(path)) {
		return;
	}
	const last = path.split("/").at(-1);
	try {
		return last ? toComponentSlug(decodeURIComponent(last)) : undefined;
	} catch {
		return;
	}
}

/**
 * How well a library matches a component: 1 plus the length of the matching
 * homepage path on the same site, 0 for the same GitHub repository, -1 for
 * no match.
 */
function scoreLibrary(
	library: LibraryRow,
	componentUrls: readonly URL[],
	componentRepo: string | undefined
): { score: number; url?: URL } {
	let score = -1;
	let matchedUrl: URL | undefined;
	const librarySites = [library.homepageUrl, library.docsUrl].map(parseUrl);
	for (const url of componentUrls) {
		const key = siteKey(url);
		if (!key) {
			continue;
		}
		for (const libraryUrl of librarySites) {
			if (siteKey(libraryUrl) !== key) {
				continue;
			}
			const length = pathPrefixLength(libraryUrl, url);
			if (length >= 0 && length + 1 > score) {
				score = length + 1;
				matchedUrl = url;
			}
		}
	}
	if (score >= 0) {
		return { score, url: matchedUrl };
	}
	const libraryRepo = repoKey(library.repoUrl) ?? repoKey(library.homepageUrl);
	return componentRepo && libraryRepo && componentRepo === libraryRepo
		? { score: 0 }
		: { score: -1 };
}

/**
 * The library a component entry without a library belongs to: the library
 * on the same site as its homepage or docs URL (shared hosts such as
 * github.com never count), or the library with the same GitHub repository.
 * When several libraries share the site, the one with the longest matching
 * homepage path wins; a tie is no match.
 */
export function matchLegacyComponent(
	component: LegacyComponentRow,
	libraries: readonly LibraryRow[]
): LegacyMatch | undefined {
	const componentUrls = [component.docsUrl, component.homepageUrl]
		.map(parseUrl)
		.filter((url): url is URL => Boolean(url));
	const componentRepo =
		repoKey(component.repoUrl) ?? repoKey(component.homepageUrl);

	let best: { library: LibraryRow; score: number; url?: URL } | undefined;
	let tie = false;
	for (const library of libraries) {
		const { score, url } = scoreLibrary(library, componentUrls, componentRepo);
		if (score < 0) {
			continue;
		}
		if (!best || score > best.score) {
			best = { library, score, url };
			tie = false;
		} else if (score === best.score) {
			tie = true;
		}
	}
	if (!best || tie) {
		return;
	}
	const slug =
		component.componentSlug ??
		(best.url ? slugFromUrl(best.url, best.library) : undefined) ??
		toComponentSlug(component.name);
	return slug ? { library: best.library, slug } : undefined;
}

export interface LegacyLinkResult {
	ambiguousOrNoMatch: Array<{ name: string; url: string }>;
	duplicates: Array<{
		name: string;
		url: string;
		library: string;
		slug: string;
	}>;
	linked: Array<{ name: string; library: string; slug: string }>;
	total: number;
}

/**
 * Links component entries that have no library to the library on their
 * site or repository. A component whose (library, slug) is already taken
 * by another entry is left alone and reported, never duplicated.
 */
export async function linkLegacyComponents(
	Entry: EntryModel
): Promise<LegacyLinkResult> {
	const libraries: LibraryRow[] = await Entry.find({
		kind: "component-library",
	})
		.select(LIBRARY_FIELDS)
		.lean();
	const unlinked: Row[] = await Entry.find({
		kind: "component",
		$or: [{ parentLibraryId: { $exists: false } }, { parentLibraryId: null }],
	})
		.select("_id name homepageUrl docsUrl repoUrl componentSlug")
		.lean();
	const result: LegacyLinkResult = {
		ambiguousOrNoMatch: [],
		duplicates: [],
		linked: [],
		total: unlinked.length,
	};
	for (const component of unlinked) {
		const match = matchLegacyComponent(component, libraries);
		if (!match) {
			result.ambiguousOrNoMatch.push({
				name: component.name,
				url: component.homepageUrl,
			});
			continue;
		}
		const taken = await Entry.findOne({
			kind: "component",
			parentLibraryId: match.library._id,
			componentSlug: match.slug,
			_id: { $ne: component._id },
		})
			.select("_id")
			.lean();
		if (taken) {
			result.duplicates.push({
				name: component.name,
				url: component.homepageUrl,
				library: match.library.slug,
				slug: match.slug,
			});
			continue;
		}
		try {
			await Entry.updateOne(
				{ _id: component._id },
				{
					$set: {
						parentLibraryId: match.library._id,
						componentLibrarySlug: match.library.slug,
						componentSlug: match.slug,
					},
				}
			);
			result.linked.push({
				name: component.name,
				library: match.library.slug,
				slug: match.slug,
			});
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
			result.duplicates.push({
				name: component.name,
				url: component.homepageUrl,
				library: match.library.slug,
				slug: match.slug,
			});
		}
	}
	return result;
}
