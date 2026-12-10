import { unstable_cache } from "next/cache";

import {
  createRepoLoader,
  GITHUB_REPO,
  GITHUB_STARS_MAX_AGE_SECONDS,
  type GithubRepoState,
} from "./github";

/*
 * The loader throws when GitHub gives no answer. The cache stores nothing
 * then and keeps serving the answer it already has, so a failed request does
 * not blank the header for an hour.
 */
const cachedRepo = unstable_cache(
  createRepoLoader(),
  ["github-repo", GITHUB_REPO],
  { revalidate: GITHUB_STARS_MAX_AGE_SECONDS },
);

/**
 * The repository's public state and star count for the docs header, asked on
 * the server at most once an hour. Null when GitHub has never answered: the
 * docs then show no GitHub link, because nothing says the link would open.
 */
export async function getGithubRepo(): Promise<GithubRepoState | null> {
  try {
    return await cachedRepo();
  } catch {
    return null;
  }
}

/** The star count when the repository is open to visitors, otherwise null. */
export async function getGithubStars(): Promise<number | null> {
  const repo = await getGithubRepo();
  return repo?.visible ? repo.stars : null;
}
