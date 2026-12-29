import { proofPlaces, proofValue, WELL_KNOWN_PATH } from "./domain-verify.ts";

/** A check is asked for at most this often per domain. */
export const CHECK_COOLDOWN_MS = 10_000;

export interface DomainDoc {
	_id: unknown;
	createdAt?: Date;
	domain: string;
	failCount?: number | null;
	lastCheckedAt?: Date | null;
	lastOkAt?: Date | null;
	method?: string | null;
	orgId: string;
	status: string;
	token: string;
	verifiedAt?: Date | null;
}

/** A domain as the people who prove it see it, with what to publish. */
export function domainShape(row: DomainDoc) {
	return {
		_id: String(row._id),
		domain: row.domain,
		status: row.status,
		method: row.method ?? null,
		verifiedAt: row.verifiedAt ?? null,
		lastCheckedAt: row.lastCheckedAt ?? null,
		failCount: row.failCount ?? 0,
		proof: {
			value: proofValue(row.token),
			token: row.token,
			...proofPlaces(row.domain),
			fileUrl: `https://${row.domain}${WELL_KNOWN_PATH}`,
			metaTag: `<meta name="updatenight-verification" content="${row.token}">`,
		},
	};
}
