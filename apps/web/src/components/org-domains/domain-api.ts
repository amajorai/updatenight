import { apiBase } from "@/src/lib/api-base";
import { reach } from "@/src/lib/reach";

/** A domain a team or a person proves they run, as the API hands it to them. */
export interface OrgDomain {
	_id: string;
	domain: string;
	failCount: number;
	lastCheckedAt: string | null;
	method: "dns" | "meta" | "file" | null;
	proof: {
		/** Names a TXT record may sit on: the domain, then _updatenight.<domain>. */
		dnsNames: string[];
		/** Pages the tag may be on; empty when only the DNS record counts. */
		homeUrls: string[];
		fileUrl: string;
		metaTag: string;
		token: string;
		/** The whole TXT value, "updatenight-verification=<token>". */
		value: string;
	};
	status: "pending" | "verified" | "lapsed";
	verifiedAt: string | null;
}

/** Calls the API as the signed-in person; throws its words when it refuses. */
export async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await reach(`${apiBase()}${path}`, {
		credentials: "include",
		...init,
	});
	const body = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) {
		throw new Error(body.error ?? "Something went wrong. Try again.");
	}
	return body;
}

const orgPath = (orgId: string) =>
	`/api/organizations/${encodeURIComponent(orgId)}/domains`;

export function listDomains(orgId: string): Promise<OrgDomain[]> {
	return callApi<OrgDomain[]>(orgPath(orgId));
}

export function addDomain(orgId: string, domain: string): Promise<OrgDomain> {
	return callApi<OrgDomain>(orgPath(orgId), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ domain }),
	});
}

export function checkDomainNow(
	orgId: string,
	id: string
): Promise<{ domain: OrgDomain; found: boolean }> {
	return callApi(`${orgPath(orgId)}/${encodeURIComponent(id)}/check`, {
		method: "POST",
	});
}

export function removeDomain(orgId: string, id: string): Promise<unknown> {
	return callApi(`${orgPath(orgId)}/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}
