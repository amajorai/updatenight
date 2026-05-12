import { env } from "@updatenight/env/server";
import type { RawCandidate } from "@updatenight/types";

interface GitHubRepo {
	description: string | null;
	full_name: string;
	homepage: string | null;
	html_url: string;
	topics: string[];
}

export async function discoverGitHubStars(): Promise<RawCandidate[]> {
	const candidates: RawCandidate[] = [];
	let page = 1;

	while (true) {
		const res = await fetch(
			`https://api.github.com/user/starred?per_page=100&page=${page}`,
			{
				headers: {
					Authorization: `token ${env.GITHUB_TOKEN}`,
					Accept: "application/vnd.github+json",
				},
			}
		);
		if (!res.ok) {
			break;
		}
		const repos = (await res.json()) as GitHubRepo[];
		if (repos.length === 0) {
			break;
		}

		for (const repo of repos) {
			const url = repo.homepage ?? repo.html_url;
			candidates.push({
				url,
				rawText: `${repo.full_name}: ${repo.description ?? ""}`,
				sourceKind: "github",
				sourceRef: repo.full_name,
				discoveredAt: new Date(),
			});
		}

		page++;
		if (repos.length < 100) {
			break;
		}
	}

	return candidates;
}
