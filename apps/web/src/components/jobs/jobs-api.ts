import type { PublicJob } from "@updatenight/types/jobs";
import { apiBase } from "@/src/lib/api-base";
import type { JobDraft } from "@/src/lib/job-draft";
import type { PostingTeam } from "@/src/lib/jobs";
import { reach } from "@/src/lib/reach";

/** A job as its own team sees it, closed ones too. */
export type TeamJob = PublicJob & { status: "closed" | "open" };

/** A refused job call, with the form field it is about when there is one. */
export class JobError extends Error {
	readonly field: string | null;
	/** True when the team has to verify a domain first. */
	readonly needsDomain: boolean;
	readonly status: number;

	constructor(
		message: string,
		status: number,
		details: { field: string | null; needsDomain: boolean }
	) {
		super(message);
		this.name = "JobError";
		this.field = details.field;
		this.needsDomain = details.needsDomain;
		this.status = status;
	}
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await reach(`${apiBase()}/api/${path}`, {
		credentials: "include",
		...init,
		...(init?.body ? { headers: { "Content-Type": "application/json" } } : {}),
	});
	const body = (await res.json().catch(() => ({}))) as T & {
		code?: string;
		error?: unknown;
		field?: string;
	};
	if (!res.ok) {
		throw new JobError(
			typeof body.error === "string"
				? body.error
				: "Something went wrong. Try again.",
			res.status,
			{
				field: body.field ?? null,
				needsDomain: body.code === "verify_domain",
			}
		);
	}
	return body;
}

const teamJobs = (orgId: string) =>
	`organizations/${encodeURIComponent(orgId)}/jobs`;
const teamJob = (orgId: string, id: string) =>
	`${teamJobs(orgId)}/${encodeURIComponent(id)}`;

export async function listTeamJobs(orgId: string): Promise<TeamJob[]> {
	return (await call<{ jobs: TeamJob[] }>(teamJobs(orgId))).jobs;
}

/** The viewer's teams, and whether each has a verified domain. */
export async function listPostingTeams(): Promise<PostingTeam[]> {
	return (await call<{ teams: PostingTeam[] }>("jobs/posting-teams")).teams;
}

export function postJob(orgId: string, draft: JobDraft): Promise<TeamJob> {
	return call(teamJobs(orgId), {
		body: JSON.stringify(draft),
		method: "POST",
	});
}

export function changeJob(
	orgId: string,
	id: string,
	patch: Partial<JobDraft> | { status: TeamJob["status"] }
): Promise<TeamJob> {
	return call(teamJob(orgId, id), {
		body: JSON.stringify(patch),
		method: "PATCH",
	});
}

export function deleteJob(orgId: string, id: string): Promise<{ ok: boolean }> {
	return call(teamJob(orgId, id), { method: "DELETE" });
}

export function saveOpenToWork(
	openToWork: boolean
): Promise<{ hasProfile: boolean; openToWork: boolean }> {
	return call("jobs/open-to-work", {
		body: JSON.stringify({ openToWork }),
		method: "PUT",
	});
}
