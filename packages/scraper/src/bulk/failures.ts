import type { Model } from "./deps.ts";
import { MAX_ATTEMPTS } from "./deps.ts";
import {
	classifyFailure,
	failureStage,
	gaveUpFields,
} from "./failure-causes.ts";
import { BULK_FILTER } from "./job.ts";

const WWW_RE = /^www\./;

// `bun run bulk failures`: the failed rows of the bulk pipeline grouped by
// stage, cause, kind and host (no paths, no shared text), and what
// --resolve does with each group. Read-only without --resolve.
//
// --resolve skips rows whose cause is the item itself (with the reason),
// and gives every other row one more try on the next run: a transient
// error may have lifted, and code changes may have fixed the rest. If that
// try fails too, the row gives up as usual.

export type FailureAction = "skip" | "retry";

export interface FailureGroup {
	action: FailureAction;
	cause: string;
	count: number;
	host: string;
	kind: string;
	stage: string;
}

interface FailedRow {
	_id: unknown;
	kind?: string;
	lastError?: string;
	url?: string;
}

export interface FailuresResult {
	failed: number;
	retried: number;
	skipped: number;
}

/** The host of a row's URL without "www.", or "no url". */
export function hostOf(url: unknown): string {
	try {
		return new URL(String(url)).hostname.replace(WWW_RE, "");
	} catch {
		return "no url";
	}
}

/** What --resolve does with a row that failed with this error. */
export function failureAction(error: string | undefined): FailureAction {
	const cause = classifyFailure(error);
	return cause.skipReason && !cause.transient ? "skip" : "retry";
}

function causeName(error: string | undefined): string {
	const cause = classifyFailure(error);
	return cause.detail && cause.detail !== cause.key
		? `${cause.key} (${cause.detail})`
		: cause.key;
}

/** Failed rows grouped, largest group first. */
export function groupFailures(rows: readonly FailedRow[]): FailureGroup[] {
	const groups = new Map<string, FailureGroup>();
	for (const row of rows) {
		const group: FailureGroup = {
			stage: failureStage(row.lastError),
			cause: causeName(row.lastError),
			action: failureAction(row.lastError),
			kind: row.kind ?? "unknown",
			host: hostOf(row.url),
			count: 0,
		};
		const key = [group.stage, group.cause, group.kind, group.host].join("|");
		const found = groups.get(key) ?? group;
		found.count++;
		groups.set(key, found);
	}
	return [...groups.values()].sort(
		(a, b) =>
			b.count - a.count ||
			`${a.stage}${a.cause}${a.host}`.localeCompare(
				`${b.stage}${b.cause}${b.host}`
			)
	);
}

export async function runFailures(
	RawSource: Model,
	options: { resolve: boolean },
	log: (line: string) => void
): Promise<FailuresResult> {
	const rows: FailedRow[] = await RawSource.find({
		...BULK_FILTER,
		failed: true,
	})
		.select({ kind: 1, url: 1, lastError: 1 })
		.lean();
	log(`failures: ${rows.length} failed rows`);
	for (const group of groupFailures(rows)) {
		log(
			`failures: ${group.count} ${group.stage} ${group.cause} ${group.kind} ${group.host} -> ${group.action}`
		);
	}
	const result: FailuresResult = {
		failed: rows.length,
		skipped: 0,
		retried: 0,
	};
	if (!options.resolve) {
		return result;
	}
	for (const row of rows) {
		const skipReason = classifyFailure(row.lastError).skipReason;
		if (failureAction(row.lastError) === "skip" && skipReason) {
			await RawSource.updateOne(
				{ _id: row._id, failed: true },
				{ $set: gaveUpFields(skipReason) }
			);
			result.skipped++;
		} else {
			await RawSource.updateOne(
				{ _id: row._id, failed: true },
				{ $set: { failed: false, attempts: MAX_ATTEMPTS - 1 } }
			);
			result.retried++;
		}
	}
	log(
		`failures: skipped ${result.skipped} with a reason, ${result.retried} get one more try on the next run`
	);
	return result;
}
