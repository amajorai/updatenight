import { ApiError } from "@/src/lib/api-error";
import type { JobMatches, PostingTeam } from "@/src/lib/jobs";
import { serverFetch } from "@/src/lib/server-api";

/** What the job pages know about the person looking at them. */
export interface JobsViewer {
	matches: JobMatches;
	signedIn: boolean;
	teams: PostingTeam[];
}

const HTTP_UNAUTHORIZED = 401;

/** The viewer's teams; none when signed out or when they cannot be read. */
export async function loadPostingTeams(): Promise<PostingTeam[]> {
	try {
		const { teams } = await serverFetch<{ teams: PostingTeam[] }>(
			"/api/jobs/posting-teams"
		);
		return teams;
	} catch {
		return [];
	}
}

/**
 * The matches and teams of the viewer. Null when the API could not say, so
 * the page leaves its own cards out instead of asking a signed-in person to
 * sign in.
 */
export async function loadJobsViewer(): Promise<JobsViewer | null> {
	const [matches, teams] = await Promise.all([
		serverFetch<JobMatches>("/api/jobs/matches").catch((error: unknown) =>
			error instanceof ApiError && error.status === HTTP_UNAUTHORIZED
				? ("signed-out" as const)
				: null
		),
		loadPostingTeams(),
	]);
	if (matches === null) {
		return null;
	}
	if (matches === "signed-out") {
		return {
			matches: { hasProfile: false, matches: [], openToWork: false },
			signedIn: false,
			teams: [],
		};
	}
	return { matches, signedIn: true, teams };
}
