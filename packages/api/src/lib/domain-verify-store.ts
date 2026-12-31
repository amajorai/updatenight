import { Resolver } from "node:dns/promises";
import {
	checkDomain,
	type DomainCheck,
	type DomainReaders,
	nextState,
	websiteHost,
} from "./domain-verify.ts";
import { fetchPreview } from "./preview.ts";
import { domainCovers } from "./shared-hosts.ts";
import { UnreadError } from "./unread-error.ts";

/**
 * Domain verification against the database: runs a check, stores what it
 * found, and keeps the Verified badge of the team's publisher pages in step
 * with its verified domains.
 */

const DNS_TIMEOUT_MS = 5000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return Promise.race([
		work,
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new UnreadError("timeout")), ms);
		}),
	]).finally(() => clearTimeout(timer));
}

/** DNS from public resolvers (fresh answers, not a stale local cache) and the guarded page reader. */
export function liveDomainReaders(): DomainReaders {
	const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 2 });
	try {
		resolver.setServers(["1.1.1.1", "8.8.8.8"]);
	} catch {
		// The system resolver then; its cache can only delay a change a little.
	}
	return {
		resolveTxt: (name) =>
			withTimeout(resolver.resolveTxt(name), DNS_TIMEOUT_MS * 2),
		fetchText: (url, accept, allowHost) =>
			fetchPreview(url, { accept, allowHost }),
	};
}

interface DomainRow {
	_id: unknown;
	domain: string;
	failCount?: number | null;
	lastOkAt?: Date | null;
	method?: string | null;
	orgId: string;
	status: string;
	token: string;
}

interface BrandRow {
	_id: unknown;
	verified?: boolean;
	verifiedBy?: string | null;
	verifiedDomain?: string | null;
	website?: string | null;
}

/**
 * Sets the badge of every publisher page the team runs: a page whose website
 * is on a verified domain of the team shows Verified; a page that got the
 * badge from a domain loses it when no verified domain covers it any more.
 * A badge an admin gave stays. Answers how many pages changed.
 */
export async function syncOrgBadges(orgId: string): Promise<number> {
	const { Brand, DomainVerification } = await import("@updatenight/db");
	const [domains, brands] = await Promise.all([
		DomainVerification.find({ orgId, status: "verified" })
			.select("domain")
			.lean<{ domain: string }[]>(),
		Brand.find({ orgId })
			.select("website verified verifiedBy verifiedDomain")
			.lean<BrandRow[]>(),
	]);
	let changed = 0;
	for (const brand of brands) {
		const host = websiteHost(brand.website);
		const proved = host
			? domains.find((row) => domainCovers(row.domain, host))?.domain
			: undefined;
		let update: Record<string, unknown> | null = null;
		if (proved) {
			if (brand.verified !== true) {
				update = {
					$set: {
						verified: true,
						verifiedBy: "domain",
						verifiedDomain: proved,
					},
				};
			} else if (brand.verifiedDomain !== proved) {
				update = { $set: { verifiedDomain: proved } };
			}
		} else if (brand.verifiedBy === "domain") {
			update = {
				$set: { verified: false },
				$unset: { verifiedBy: 1, verifiedDomain: 1 },
			};
		} else if (brand.verifiedDomain) {
			update = { $unset: { verifiedDomain: 1 } };
		}
		if (update) {
			await Brand.updateOne({ _id: brand._id }, update);
			changed++;
		}
	}
	return changed;
}

/** Runs one check of a stored domain, saves the result and syncs badges. */
export async function runStoredCheck(
	row: DomainRow,
	readers: DomainReaders,
	now: Date = new Date()
): Promise<DomainCheck & { status: string }> {
	const { DomainVerification } = await import("@updatenight/db");
	const check = await checkDomain(row.domain, row.token, readers);
	const state = nextState(
		{
			failCount: row.failCount ?? 0,
			lastOkAt: row.lastOkAt,
			method: row.method,
			status: row.status,
		},
		check,
		now
	);
	const set: Record<string, unknown> = {
		status: state.status,
		failCount: state.failCount,
		lastCheckedAt: now,
	};
	if (check.ok) {
		set.lastOkAt = now;
		set.method = check.method;
		if (row.status !== "verified") {
			set.verifiedAt = now;
		}
	}
	const update: Record<string, unknown> = { $set: set };
	if (state.nextCheckAt) {
		set.nextCheckAt = state.nextCheckAt;
	} else {
		update.$unset = { nextCheckAt: 1 };
	}
	await DomainVerification.updateOne({ _id: row._id }, update);
	// Always: the team may have claimed a page or changed its website since.
	await syncOrgBadges(row.orgId);
	return { ...check, status: state.status };
}

export interface RecheckStats {
	checked: number;
	lapsed: number;
}

/** Checks the verified domains that are due, oldest due first. */
export async function recheckDueDomains(
	readers: DomainReaders,
	limit = 50,
	now: Date = new Date()
): Promise<RecheckStats> {
	const { DomainVerification } = await import("@updatenight/db");
	const due = await DomainVerification.find({
		status: "verified",
		nextCheckAt: { $lte: now },
	})
		.sort({ nextCheckAt: 1 })
		.limit(limit)
		.lean<DomainRow[]>();
	let lapsed = 0;
	for (const row of due) {
		const result = await runStoredCheck(row, readers, now);
		if (result.status === "lapsed") {
			lapsed++;
		}
	}
	return { checked: due.length, lapsed };
}

/** True when the team has at least one verified domain. */
export async function orgHasVerifiedDomain(orgId: string): Promise<boolean> {
	const { DomainVerification } = await import("@updatenight/db");
	const found = await DomainVerification.exists({ orgId, status: "verified" });
	return Boolean(found);
}
