import { gitConfig } from "./shared";

/*
 * The GitHub repository of Update Night and its star count, for the star
 * button in the docs header. The button is the one on Alchemy
 * (apps/web/src/components/github-link.tsx there): a star and the count.
 *
 * Only a repository that GitHub shows to everyone gets a button. While the
 * repository is private, a visitor who opens it gets GitHub's 404 page, so
 * the docs show no link to it at all.
 */

export const GITHUB_REPO = `${gitConfig.user}/${gitConfig.repo}`;
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_REPO_API_URL = `https://api.github.com/repos/${GITHUB_REPO}`;

/** How long a fetched answer is reused, in seconds. */
export const GITHUB_STARS_MAX_AGE_SECONDS = 3600;

/** How long a failed fetch is not tried again, in milliseconds. */
export const GITHUB_STARS_RETRY_MS = 5 * 60 * 1000;

const FETCH_TIMEOUT_MS = 5000;

/**
 * What GitHub says about the repository: open to everyone with this many
 * stars, or not open to visitors (private, renamed away or deleted).
 */
export type GithubRepoState =
  | { visible: true; stars: number }
  | { visible: false };

/** The star count of a GitHub "get a repository" response, or null. */
export function parseStarCount(json: unknown): number | null {
  if (typeof json !== "object" || json === null) {
    return null;
  }
  const count = (json as { stargazers_count?: unknown }).stargazers_count;
  return typeof count === "number" && Number.isInteger(count) && count >= 0
    ? count
    : null;
}

/** Trims to one decimal without rounding up, so 1,999 never reads as 2k. */
function oneDecimal(value: number): string {
  return (Math.floor(value * 10) / 10).toString();
}

/** A star count as a header shows it: 847, 1.2k, 12.4k, 128k, 1.2m. */
export function formatStarCount(count: number): string {
  if (count < 1000) {
    return String(count);
  }
  if (count < 100_000) {
    return `${oneDecimal(count / 1000)}k`;
  }
  if (count < 1_000_000) {
    return `${Math.floor(count / 1000)}k`;
  }
  return `${oneDecimal(count / 1_000_000)}m`;
}

/**
 * Asks GitHub about the repository the way a visitor would, without a token:
 * a private repository answers 404, exactly as its page does in a browser.
 * Null when GitHub cannot be reached, limits the caller or answers with
 * something else. It never throws. Callers cache the result; there is no retry.
 */
export async function fetchGithubRepo(
  fetcher: typeof fetch = fetch,
): Promise<GithubRepoState | null> {
  try {
    const response = await fetcher(GITHUB_REPO_API_URL, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status === 404) {
      return { visible: false };
    }
    if (!response.ok) {
      return null;
    }
    const stars = parseStarCount(await response.json());
    return stars === null ? null : { stars, visible: true };
  } catch {
    return null;
  }
}

/**
 * A loader for a cache that keeps its last value when the loader throws. It
 * throws when GitHub gave no answer, so one bad request never replaces a
 * known count. After a failure it waits GITHUB_STARS_RETRY_MS before it asks
 * GitHub again, so page renders do not queue behind a request that fails.
 */
export function createRepoLoader(
  fetchRepo: () => Promise<GithubRepoState | null> = fetchGithubRepo,
  now: () => number = Date.now,
): () => Promise<GithubRepoState> {
  let retryAt = 0;
  return async () => {
    if (now() < retryAt) {
      throw new Error("GitHub repository: waiting before the next try");
    }
    const state = await fetchRepo();
    if (state === null) {
      retryAt = now() + GITHUB_STARS_RETRY_MS;
      throw new Error("GitHub repository: no answer");
    }
    return state;
  };
}

/** What a screen reader says for the star button. */
export function githubLabel(stars: number): string {
  return `Update Night on GitHub, ${stars} ${stars === 1 ? "star" : "stars"}`;
}

/** The source file of a docs page on GitHub. `path` is relative to content/docs. */
export function githubSourceUrl(path: string): string {
  return `${GITHUB_URL}/blob/${gitConfig.branch}/apps/fumadocs/content/docs/${path}`;
}
