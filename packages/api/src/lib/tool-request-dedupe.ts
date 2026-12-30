import { cleanQuery } from "@updatenight/types/canonical-url";
import { entryNameKey, siteKey } from "@updatenight/types/entry-dedupe";
import type { ToolRequestMatch } from "@updatenight/types/tool-request";
import { connectedDb } from "./connected-db.ts";

// One request per link: a requested address is reduced to a key (host, path
// and query) and compared with the directory and with requests that still wait.
// Pure functions here; the lookups at the end read the database.

/** Hosts where the first two path parts name the project (owner/repo). */
const REPO_HOSTS = new Set([
	"bitbucket.org",
	"codeberg.org",
	"github.com",
	"gitlab.com",
	"huggingface.co",
]);
const WWW_PREFIX = /^www\./;
const TRAILING_SLASHES = /\/+$/;
const INDEX_PAGE = /\/index\.html?$/;
const GIT_SUFFIX = /\.git$/;
const SLUG_UNSAFE = /[^a-z0-9]+/g;
const SLUG_EDGES = /^-+|-+$/g;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\/]/g;
const NAME_MIN_CHARS = 2;
const CANDIDATE_LIMIT = 40;

function safeDecode(path: string): string {
	try {
		return decodeURI(path);
	} catch {
		return path;
	}
}

/**
 * The address reduced to lower-case host (no www), path (no trailing slash)
 * and query (sorted, no tracking parts), without the hash. The query keeps
 * its case: two YouTube videos can differ only in that. On a code host only
 * owner/repo counts. Null for a value that is not an http(s) URL.
 */
export function urlKey(value: string): string | null {
	if (!URL.canParse(value)) {
		return null;
	}
	const url = new URL(value);
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		return null;
	}
	const host = url.hostname.toLowerCase().replace(WWW_PREFIX, "");
	let path = safeDecode(url.pathname)
		.toLowerCase()
		.replace(INDEX_PAGE, "")
		.replace(TRAILING_SLASHES, "");
	if (REPO_HOSTS.has(host)) {
		path = path.split("/").slice(0, 3).join("/").replace(GIT_SUFFIX, "");
		return `${host}${path}`;
	}
	return `${host}${path}${cleanQuery(url, host)}`;
}

/** The key without its query, which is how older requests stored it. */
function withoutQuery(key: string): string {
	return key.split("?", 1)[0] ?? key;
}

/** The directory slug a name would get. */
export function slugify(name: string): string {
	return name.toLowerCase().replace(SLUG_UNSAFE, "-").replace(SLUG_EDGES, "");
}

export interface DirectoryCandidate {
	_id: unknown;
	homepageUrl?: string | null;
	kind: string;
	name: string;
	repoUrl?: string | null;
	slug: string;
	/** Only a published entry has a page that a member can open. */
	status?: string | null;
}

function asMatch(entry: DirectoryCandidate): ToolRequestMatch {
	return {
		entryId: String(entry._id),
		kind: entry.kind,
		name: entry.name,
		slug: entry.slug,
	};
}

/** The name on its site ("papra@papra.app"), or null. */
function nameAtSite(
	name: string | null | undefined,
	url: string | null | undefined
): string | null {
	const key = entryNameKey(name);
	const site = siteKey(url);
	return key.length >= NAME_MIN_CHARS && site ? `${key}@${site}` : null;
}

/**
 * The directory entry a request repeats: one whose homepage or repository
 * has the same key wins; then one with the same name on the same site
 * (the same rule as the dedupe keys of entries); else one whose slug is the
 * slug of the requested name. Null when nothing matches.
 */
export function findDuplicate(
	candidates: readonly DirectoryCandidate[],
	request: { name?: string | null; url: string }
): ToolRequestMatch | null {
	const key = urlKey(request.url);
	if (key) {
		const byLink = candidates.find((entry) =>
			[entry.homepageUrl, entry.repoUrl].some(
				(link) => typeof link === "string" && urlKey(link) === key
			)
		);
		if (byLink) {
			return asMatch(byLink);
		}
	}
	const named = nameAtSite(request.name, request.url);
	const bySite = named
		? candidates.find(
				(entry) => nameAtSite(entry.name, entry.homepageUrl) === named
			)
		: undefined;
	if (bySite) {
		return asMatch(bySite);
	}
	const slug = slugify(request.name ?? "");
	if (slug.length < NAME_MIN_CHARS) {
		return null;
	}
	const byName = candidates.find((entry) => entry.slug === slug);
	return byName ? asMatch(byName) : null;
}

function escapeRegex(value: string): string {
	return value.replace(REGEX_SPECIAL, "\\$&");
}

/**
 * A database pattern for links that start with the key's host, or with
 * owner/repo on a code host. Exact key equality is checked afterwards.
 */
export function linkPattern(key: string): RegExp {
	const [host = "", ...rest] = withoutQuery(key).split("/");
	const prefix = REPO_HOSTS.has(host) && rest.length > 0 ? key : host;
	return new RegExp(
		`^https?://(www\\.)?${escapeRegex(prefix)}(?=[/:?#.]|$)`,
		"i"
	);
}

/** Published and draft entries on the same site or with the same slug. */
export async function directoryCandidates(request: {
	name?: string | null;
	url: string;
}): Promise<DirectoryCandidate[]> {
	const key = urlKey(request.url);
	const slug = slugify(request.name ?? "");
	const or: Record<string, unknown>[] = [];
	if (key) {
		const pattern = linkPattern(key);
		or.push({ homepageUrl: pattern }, { repoUrl: pattern });
	}
	if (slug.length >= NAME_MIN_CHARS) {
		or.push({ slug });
	}
	if (or.length === 0) {
		return [];
	}
	const { Entry } = await connectedDb();
	return (await Entry.find({
		status: { $ne: "archived" },
		kind: { $ne: "component" },
		$or: or,
	})
		.select("kind slug name homepageUrl repoUrl status")
		.limit(CANDIDATE_LIMIT)
		.lean()) as unknown as DirectoryCandidate[];
}

export type DuplicateCheck =
	| { kind: "listed"; entry: ToolRequestMatch }
	| { kind: "requested"; own: boolean }
	/** An entry that is still a draft: it waits for review, without a page. */
	| { kind: "held" }
	| { kind: "new" };

/** The members whose request for this link still waits. */
async function waitingFor(key: string): Promise<(string | undefined)[]> {
	const { ToolRequest } = await connectedDb();
	const rows = (await ToolRequest.find({
		urlKey: { $in: [...new Set([key, withoutQuery(key)])] },
		status: "pending",
	})
		.select("userId url")
		.limit(CANDIDATE_LIMIT)
		.lean()) as unknown as { url: string; userId?: string }[];
	// An older key has no query, so many links share it: the link decides.
	return rows.filter((row) => urlKey(row.url) === key).map((row) => row.userId);
}

/**
 * Whether a new request repeats a published entry, a request that still
 * waits or an entry held back as a draft. A rejected request may be asked
 * again.
 */
export async function checkDuplicate(
	request: { name?: string | null; url: string },
	userId: string
): Promise<DuplicateCheck> {
	const candidates = await directoryCandidates(request);
	const published = candidates.filter((entry) => entry.status === "published");
	const listed = findDuplicate(published, request);
	if (listed) {
		return { kind: "listed", entry: listed };
	}
	const key = urlKey(request.url);
	const waiting = key ? await waitingFor(key) : [];
	if (waiting.length > 0) {
		return { kind: "requested", own: waiting.includes(userId) };
	}
	// Only drafts are left to match here.
	return { kind: findDuplicate(candidates, request) ? "held" : "new" };
}
