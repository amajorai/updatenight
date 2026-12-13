/**
 * GTM's CSV import (outreach-1209 first-batch candidates file): the
 * TARGETING section 10 fields plus `listing_url` and `notes`. Each row is
 * read, then vetted like a finder target (MX, not disposable, not
 * suppressed, not a member, P1 still listed and unclaimed, P2 not listed,
 * the source page re-read now with the exact text still there). The
 * `views_30d` and `category_url` columns are ignored: both come from our
 * own data. Rejected rows keep their reason for the admin view.
 */
import {
	emailDomain,
	isValidSyntax,
	maskEmail,
	normalizeEmail,
	siteCountry,
} from "./address.ts";
import { parseCsv } from "./csv.ts";
import { existingTargetReason, saveTarget } from "./queue.ts";
import {
	CONTACT_PURPOSES,
	type ContactPurpose,
	FOUND_VIA,
	type FoundVia,
	type OutreachTargetData,
	SEGMENTS,
	type Segment,
} from "./types.ts";
import { type VetDeps, vetTarget } from "./vet.ts";

const REQUIRED_COLUMNS = [
	"segment",
	"project",
	"greeting",
	"email",
	"email_source_url",
	"email_source_text",
	"contact_purpose",
	"found_via",
] as const;
const SEGMENT_EXTRA_COLUMNS = [
	"manifest_file",
	"package",
	"version",
	"advisory_id",
	"severity",
	"fixed_version",
	"advisory_url",
	"launch_when",
	"launch_source_url",
	"launchpad_url",
	"fit_phrase",
	"perk_summary",
	"includes_ryu",
	"builders_url",
	"role_title",
	"careers_url",
	"job_price",
	"post_job_url",
] as const;
const COUNTRY_RE = /^[A-Z]{2}$/;

export interface ImportRow {
	emailMasked: string | null;
	notes: string;
	preview: { body: string; subject: string } | null;
	project: string;
	reason: string | null;
	/** The CSV line number (the header is line 1). */
	row: number;
	segment: string;
	status: "queued" | "rejected";
	targetId: string | null;
}

export interface ImportReport {
	queued: number;
	rejected: number;
	rows: ImportRow[];
}

function isOneOf<T extends string>(
	list: readonly T[],
	value: string
): value is T {
	return (list as readonly string[]).includes(value);
}

function validZone(zone: string): boolean {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

function sourceHost(url: string): string | null {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return null;
	}
}

/** A draft target from one CSV record, or why the record is unusable. */
export function draftFromRecord(
	record: Record<string, string>,
	now: Date
): { draft: OutreachTargetData } | { reason: string } {
	const missing = REQUIRED_COLUMNS.filter((name) => !record[name]);
	if (missing.length > 0) {
		return { reason: `missing ${missing.join(", ")}` };
	}
	const get = (name: string) => record[name]?.trim() ?? "";
	const segment = get("segment").toUpperCase();
	const purpose = get("contact_purpose").toLowerCase();
	const foundVia = get("found_via");
	const email = normalizeEmail(get("email"));
	const country = get("country").toUpperCase();
	const timezone = get("timezone");
	if (!isOneOf<Segment>(SEGMENTS, segment)) {
		return { reason: `unknown segment ${segment}` };
	}
	if (!isOneOf<ContactPurpose>(CONTACT_PURPOSES, purpose)) {
		return { reason: "contact_purpose must be contact, press or partnerships" };
	}
	if (!isOneOf<FoundVia>(FOUND_VIA, foundVia)) {
		return { reason: `found_via must be one of: ${FOUND_VIA.join(", ")}` };
	}
	if (!isValidSyntax(email)) {
		return { reason: "email is not a valid address" };
	}
	const domain = emailDomain(email);
	if (get("domain") && get("domain").toLowerCase() !== domain) {
		return { reason: "domain column does not match the address" };
	}
	if (country && !COUNTRY_RE.test(country)) {
		return { reason: "country must be a two-letter code" };
	}
	if (timezone && !validZone(timezone)) {
		return { reason: "timezone is not an IANA zone" };
	}
	const host = sourceHost(get("email_source_url"));
	const extra: Record<string, string> = {};
	for (const name of SEGMENT_EXTRA_COLUMNS) {
		if (get(name)) {
			extra[name] = get(name);
		}
	}
	return {
		draft: {
			segment,
			project: get("project"),
			company: get("company") || null,
			greeting: get("greeting"),
			email,
			domain,
			emailSourceUrl: get("email_source_url"),
			emailSourceText: get("email_source_text"),
			emailReadAt: now,
			contactPurpose: purpose,
			country: country || (host ? siteCountry(host) : null),
			timezone: timezone || null,
			region: "asia",
			foundVia,
			category: get("category") || null,
			categoryUrl: null,
			listingUrl: get("listing_url") || null,
			entryId: null,
			views30d: null,
			extra,
		},
	};
}

async function importRecord(
	deps: VetDeps,
	record: Record<string, string>,
	row: number
): Promise<ImportRow> {
	const base = {
		row,
		project: record.project ?? "",
		segment: (record.segment ?? "").toUpperCase(),
		notes: record.notes ?? "",
	};
	const parsed = draftFromRecord(record, deps.now);
	if ("reason" in parsed) {
		const email = normalizeEmail(record.email ?? "");
		return {
			...base,
			emailMasked: isValidSyntax(email) ? maskEmail(email) : null,
			status: "rejected",
			reason: parsed.reason,
			preview: null,
			targetId: null,
		};
	}
	const { draft } = parsed;
	const known = await existingTargetReason(deps.store, draft.email);
	const vetted = known
		? { ok: false as const, reason: known }
		: await vetTarget(deps, draft);
	const saved = await saveTarget(deps.store, {
		data: vetted.ok ? vetted.data : draft,
		origin: "import",
		reason: vetted.ok ? null : vetted.reason,
	});
	return {
		...base,
		emailMasked: maskEmail(draft.email),
		status: saved.status,
		reason: saved.status === "rejected" ? saved.reason : null,
		preview: vetted.ok && saved.status === "queued" ? vetted.preview : null,
		targetId: saved.target?.id ?? null,
	};
}

/** Imports GTM's CSV. Rows are vetted one by one, in file order. */
export async function importCandidates(
	deps: VetDeps & { actorId: string },
	csvText: string
): Promise<ImportReport> {
	const records = parseCsv(csvText);
	const rows: ImportRow[] = [];
	for (const [index, record] of records.entries()) {
		rows.push(await importRecord(deps, record, index + 2));
	}
	const queued = rows.filter((row) => row.status === "queued").length;
	const report = { rows, queued, rejected: rows.length - queued };
	await deps.store.logEvent(
		"import",
		`CSV import: ${report.queued} queued, ${report.rejected} rejected`,
		deps.actorId
	);
	return report;
}
