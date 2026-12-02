import { isPublicRepo } from "@updatenight/types/github-visibility";
import { canonicalizeUrl } from "./canonical-url.ts";
import type { EntryIndex } from "./entry-index.ts";
import {
	GITHUB_STARS_CHANNEL,
	type SourceMessage,
	type UrlShare,
} from "./shares.ts";

const GITHUB_API = "https://api.github.com";
const PAGE_SIZE = 100;
/** Stops a broken pagination loop; 100 pages are 10,000 stars. */
const MAX_PAGES = 100;
/** GitHub's login rule: 1 to 39 letters, digits or single inner hyphens. */
const GITHUB_LOGIN_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const NEXT_LINK_RE = /<([^>]+)>;\s*rel="next"/;

/** One item of `GET /users/{user}/starred` with the star+json media type. */
export interface GithubStarredItem {
	repo: {
		archived?: boolean;
		description?: string | null;
		fork?: boolean;
		full_name: string;
		homepage?: string | null;
		html_url: string;
		language?: string | null;
		/** Always present on GitHub's answer; a missing flag counts as private. */
		private?: boolean;
		pushed_at?: string | null;
		stargazers_count?: number;
		topics?: string[];
		/** "public", "private" or "internal". */
		visibility?: string;
	};
	starred_at: string;
}

export interface GithubFetchDeps {
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	token?: string;
}

export function isValidGithubLogin(login: string): boolean {
	return GITHUB_LOGIN_RE.test(login);
}

/** The login to read stars of: the flag, else the env value. Throws when neither is usable. */
export function resolveStarsUser(
	flag: string | undefined,
	envValue: string | undefined
): string {
	const login = (flag ?? envValue ?? "").trim();
	if (!login) {
		throw new Error(
			"No GitHub user: pass --user <login> or set GITHUB_USERNAME"
		);
	}
	if (!isValidGithubLogin(login)) {
		throw new Error(`"${login.slice(0, 60)}" is not a valid GitHub login`);
	}
	return login;
}

function starText(repo: GithubStarredItem["repo"]): string {
	const homepage = repo.homepage?.trim();
	return [
		"Starred on GitHub by the curator",
		repo.description?.trim() ?? "",
		repo.topics?.length ? `Topics: ${repo.topics.join(", ")}` : "",
		repo.language ? `Language: ${repo.language}` : "",
		typeof repo.stargazers_count === "number"
			? `Stars: ${repo.stargazers_count}`
			: "",
		homepage ? `Homepage: ${homepage}` : "",
		repo.fork ? "Fork of another repository" : "",
		repo.pushed_at ? `Last push: ${repo.pushed_at.slice(0, 10)}` : "",
	]
		.filter(Boolean)
		.join("\n");
}

/**
 * One source message per star. `onlyUrl` keeps the homepage and any URL in
 * the description from becoming a second row of the same star.
 */
export function starToSource(item: GithubStarredItem): SourceMessage {
	const { repo } = item;
	return {
		kind: "github",
		id: `star:${repo.full_name}`,
		channelName: GITHUB_STARS_CHANNEL,
		date: new Date(item.starred_at),
		text: starText(repo),
		embeds: [
			{
				title: repo.full_name,
				description: repo.description ?? undefined,
				siteName: "GitHub",
				url: repo.html_url,
			},
		],
		onlyUrl: repo.html_url,
	};
}

export interface ParsedStars {
	/** Archived repos, left out at ingest. */
	archived: number;
	messages: SourceMessage[];
	/**
	 * Canonical URLs of private and internal repos. Nothing else of them is
	 * kept: no name, description or topics reach a message, the model or
	 * the database. Ingest uses the URLs only to close rows of older runs.
	 */
	privateUrls: string[];
}

/**
 * Source messages for the stars worth storing. Private and internal repos
 * are dropped first, before anything else reads them; archived repos are
 * counted apart.
 */
export function parseStarredItems(
	items: readonly GithubStarredItem[]
): ParsedStars {
	const parsed: ParsedStars = { archived: 0, messages: [], privateUrls: [] };
	for (const item of items) {
		if (!(item?.repo?.full_name && item.repo.html_url && item.starred_at)) {
			continue;
		}
		if (!isPublicRepo(item.repo)) {
			const url = canonicalizeUrl(item.repo.html_url);
			if (url) {
				parsed.privateUrls.push(url);
			}
			continue;
		}
		if (item.repo.archived) {
			parsed.archived++;
			continue;
		}
		parsed.messages.push(starToSource(item));
	}
	return parsed;
}

export class GithubRateLimitError extends Error {
	constructor(resetAt: Date | null) {
		super(
			`GitHub rate limit reached while reading stars${resetAt ? `; it resets at ${resetAt.toISOString()}` : ""}. Nothing was stored; run again later or set GITHUB_PUBLIC_TOKEN.`
		);
		this.name = "GithubRateLimitError";
	}
}

function isRateLimited(response: Response): boolean {
	return (
		response.status === 429 ||
		(response.status === 403 &&
			response.headers.get("x-ratelimit-remaining") === "0")
	);
}

function resetTime(response: Response): Date | null {
	const reset = Number(response.headers.get("x-ratelimit-reset"));
	return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000) : null;
}

/**
 * Every star of `user` that GitHub returns (private ones too when the token can read them; parseStarredItems drops those), newest first, following the `next` link.
 * A rate limit or any other error throws: never a silent partial list.
 */
export async function fetchStarredItems(
	user: string,
	deps: GithubFetchDeps,
	log: (line: string) => void = () => undefined
): Promise<GithubStarredItem[]> {
	if (!isValidGithubLogin(user)) {
		throw new Error("Not a valid GitHub login");
	}
	const headers: Record<string, string> = {
		Accept: "application/vnd.github.star+json",
		"X-GitHub-Api-Version": "2022-11-28",
		...(deps.token ? { Authorization: `Bearer ${deps.token}` } : {}),
	};
	const all: GithubStarredItem[] = [];
	let url: string | null =
		`${GITHUB_API}/users/${encodeURIComponent(user)}/starred?per_page=${PAGE_SIZE}`;
	for (let pages = 0; url; pages++) {
		if (pages >= MAX_PAGES) {
			throw new Error(`GitHub stars: more than ${MAX_PAGES} pages, stopped`);
		}
		const response = await deps.fetch(url, { headers, redirect: "error" });
		if (isRateLimited(response)) {
			throw new GithubRateLimitError(resetTime(response));
		}
		if (!response.ok) {
			throw new Error(`GitHub stars API error ${response.status}`);
		}
		const page = (await response.json()) as GithubStarredItem[];
		if (!Array.isArray(page)) {
			throw new Error("GitHub stars API returned an unexpected answer");
		}
		all.push(...page);
		const next = NEXT_LINK_RE.exec(response.headers.get("link") ?? "")?.[1];
		url = next?.startsWith(`${GITHUB_API}/`) ? next : null;
	}
	log(`github stars of ${user}: ${all.length}`);
	return all;
}

export interface StarSkipCounts {
	/** Stars that already match a catalog entry. */
	skippedCatalog: number;
	/** Stars whose URL has a row from the old one-at-a-time GitHub import. */
	skippedLegacy: number;
	/** Stars whose URL a Discord or Telegram row already holds. */
	skippedShared: number;
}

export interface StarLookup {
	chatUrls: ReadonlySet<string>;
	entries: Pick<EntryIndex, "find">;
	/** URLs of older kind github rows that are not star rows. */
	legacyUrls: ReadonlySet<string>;
	/** URLs that already have a star row: always passed on, so reruns stay idempotent. */
	starUrls: ReadonlySet<string>;
}

/**
 * Drops the stars the chat scrape already handled, so they do not spend
 * account usage twice. Pure: the caller loads the lookup sets.
 */
export function filterStarShares(
	shares: readonly UrlShare[],
	lookup: StarLookup
): { counts: StarSkipCounts; kept: UrlShare[] } {
	const counts: StarSkipCounts = {
		skippedShared: 0,
		skippedCatalog: 0,
		skippedLegacy: 0,
	};
	const kept: UrlShare[] = [];
	for (const share of shares) {
		const url = canonicalizeUrl(share.url) ?? share.url;
		if (lookup.starUrls.has(url)) {
			kept.push(share);
		} else if (lookup.chatUrls.has(url)) {
			counts.skippedShared++;
		} else if (lookup.entries.find([url])) {
			counts.skippedCatalog++;
		} else if (lookup.legacyUrls.has(url)) {
			counts.skippedLegacy++;
		} else {
			kept.push(share);
		}
	}
	return { counts, kept };
}
