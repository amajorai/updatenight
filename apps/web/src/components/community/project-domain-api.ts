import type { ShowcaseProject } from "@updatenight/types";
import {
	callApi,
	type OrgDomain,
} from "@/src/components/org-domains/domain-api";

/** The proof of a project's domain, as the API hands it to the owner. */
export interface ProjectDomainState {
	/** The domain of the project's website, null without one. */
	domain: string | null;
	/** False for a site many people share, such as github.com. */
	provable: boolean;
	/** The owner's own proof of this domain, once they started one. */
	record: OrgDomain | null;
	/** On a hosting platform, where there is no DNS of your own. */
	sharedHost: boolean;
	verified: ShowcaseProject["verified"] | null;
}

const path = (projectId: string) =>
	`/api/community/projects/${encodeURIComponent(projectId)}/domain`;

export function readProjectDomain(
	projectId: string
): Promise<ProjectDomainState> {
	return callApi(path(projectId));
}

export function startProjectDomain(
	projectId: string
): Promise<ProjectDomainState> {
	return callApi(path(projectId), { method: "POST" });
}

export function checkProjectDomain(
	projectId: string
): Promise<ProjectDomainState & { found: boolean }> {
	return callApi(`${path(projectId)}/check`, { method: "POST" });
}

export function removeProjectDomain(
	projectId: string
): Promise<ProjectDomainState> {
	return callApi(path(projectId), { method: "DELETE" });
}
