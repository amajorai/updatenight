import { env } from "@updatenight/env/server";
import type { RawCandidate } from "@updatenight/types";
import {
	isPublicRepo,
	type RepoVisibility,
} from "@updatenight/types/github-visibility";

const PLACEHOLDER_HOMEPAGE =
	/^https?:\/\/(www\.)?(example\.com|localhost|placeholder\.com)\/?$/i;

interface GitHubRepo extends RepoVisibility {
	description: string | null;
	full_name: string;
	homepage: string | null;
	html_url: string;
	topics: string[];
}

function buildRawText(repo: GitHubRepo): string {
	const homepage = repo.homepage?.trim() ?? "";
	const hasRealHomepage =
		homepage.startsWith("http") &&
		!PLACEHOLDER_HOMEPAGE.test(homepage) &&
		homepage !== "#";

	return [
		`${repo.full_name}: ${repo.description ?? ""}`,
		repo.topics.length > 0 ? `Topics: ${repo.topics.join(", ")}` : "",
		hasRealHomepage ? `Homepage: ${homepage}` : "",
	]
		.filter(Boolean)
		.join("\n");
}

async function fetchStarPage(page: number): Promise<GitHubRepo[]> {
	const headers: Record<string, string> = {
		Accept: "application/vnd.github+json",
	};
	// Public repositories only: never a token that can read private ones.
	if (env.GITHUB_PUBLIC_TOKEN) {
		headers.Authorization = `token ${env.GITHUB_PUBLIC_TOKEN}`;
	}
	if (!env.GITHUB_USERNAME) {
		throw new Error(
			"GITHUB_USERNAME is not set (required for GitHub stars import)"
		);
	}
	const res = await fetch(
		`https://api.github.com/users/${env.GITHUB_USERNAME}/starred?per_page=100&page=${page}`,
		{ headers }
	);
	if (!res.ok) {
		throw new Error(`GitHub stars API error: ${res.status} ${res.statusText}`);
	}
	return res.json() as Promise<GitHubRepo[]>;
}

export async function discoverGitHubStars(
	limit?: number
): Promise<RawCandidate[]> {
	const candidates: RawCandidate[] = [];
	let page = 1;

	while (true) {
		const repos = await fetchStarPage(page);
		if (repos.length === 0) {
			break;
		}

		for (const repo of repos) {
			// A private star never leaves this function: not to the model,
			// not to the queue.
			if (!isPublicRepo(repo)) {
				continue;
			}
			// Always scrape html_url (GitHub page with README + topics).
			// Real homepage is embedded in rawText as a hint for the AI.
			candidates.push({
				url: repo.html_url,
				rawText: buildRawText(repo),
				sourceKind: "github",
				sourceRef: repo.full_name,
				discoveredAt: new Date(),
			});

			if (limit && candidates.length >= limit) {
				return candidates;
			}
		}

		page++;
		if (repos.length < 100) {
			break;
		}
	}

	return candidates;
}
