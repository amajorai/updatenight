"use server";

import { fetchListOrEmpty } from "@/src/lib/server-action";

/** A public publisher page that an organization (its team) runs. */
export interface OrgPublisherPage {
	_id: string;
	description?: string;
	logo?: string;
	name: string;
	slug: string;
	verified?: boolean;
	/** The proved domain the badge came from, if any. */
	verifiedDomain?: string;
	website?: string;
}

/**
 * The publisher pages this organization runs. An organization is the team
 * behind a publisher: an approved claim points the publisher at it. Empty
 * when it runs none yet, or when the list cannot be read.
 */
export async function fetchOrgPublishersAction(
	orgId: string
): Promise<OrgPublisherPage[]> {
	return await fetchListOrEmpty<OrgPublisherPage>(
		`/api/brands/by-org/${encodeURIComponent(orgId)}`
	);
}
