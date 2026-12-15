import { MAX_ATTEMPTS } from "./deps.ts";

// Why a bulk pipeline row failed, read from the error text the stages store
// in RawSource.lastError ("extract: ...", "triage: ...", "news: ...").
//
// An item cause says the item itself could not be read or answered: once
// the row gives up it is skipped with that reason, since another run will
// not help. A transient detail (a rate limit, a timeout, a network or 5xx
// error) says a later try may work. Anything else (the AI backend or the
// database failed) says nothing about the item and stays failed for a
// person to look at.

export interface FailureCause {
	/** The transient detail inside the error, when there is one. */
	detail: string | null;
	/** Short stable name of the cause, for reports. */
	key: string;
	/** The skip reason once the row gives up; null keeps it failed. */
	skipReason: string | null;
	/** True when a later try may work. */
	transient: boolean;
}

const ITEM_CAUSES: ReadonlyArray<readonly [string, RegExp, string]> = [
	[
		"no-triage-answer",
		/^triage: no answer for this item/,
		"the model gave no triage answer",
	],
	[
		"no-news-answer",
		/^news: no answer for this item/,
		"the model gave no news answer",
	],
	[
		"repo-gone",
		/GitHub API (?:404|410|451)\b|repository access blocked|repository has been disabled/i,
		"repository gone or blocked",
	],
	[
		"unreadable-no-context",
		/page unreadable and no shared context/,
		"page unreadable and nothing was shared about it",
	],
	[
		"unreadable-no-product",
		/page unreadable \(.*\) and the shared context/,
		"page unreadable and the shared text names no product",
	],
	[
		"no-product-name",
		/answer had no product name/,
		"the model named no product",
	],
	[
		"unusable-answer",
		/not valid JSON|answer unusable|Type validation failed|No object generated/i,
		"the model gave no usable answer",
	],
];

const TRANSIENT: ReadonlyArray<readonly [string, RegExp]> = [
	["rate-limit", /rate limit|GitHub API (?:403|429) for/i],
	["timeout", /timed? ?out|Timeout after|TimeoutError|operation was aborted/i],
	[
		"network",
		/ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|fetch failed|socket hang up/i,
	],
	["server-error", /(?:HTTP|API|status) 5\d\d\b/i],
];

const STAGE_RE = /^(triage|extract|news):/;

export function classifyFailure(error = ""): FailureCause {
	const detail = TRANSIENT.find(([, pattern]) => pattern.test(error))?.[0];
	const item = ITEM_CAUSES.find(([, pattern]) => pattern.test(error));
	if (item) {
		return {
			key: item[0],
			skipReason: item[2],
			detail: detail ?? null,
			transient: Boolean(detail),
		};
	}
	return {
		key: detail ?? "other",
		skipReason: null,
		detail: detail ?? null,
		transient: Boolean(detail),
	};
}

/** The stage that stored an error: the word before the first colon. */
export function failureStage(error = ""): string {
	return STAGE_RE.exec(error)?.[1] ?? "unknown";
}

/** The RawSource fields of a row that gave up on an item cause. */
export function gaveUpFields(skipReason: string): Record<string, unknown> {
	return {
		failed: false,
		processed: true,
		"triage.type": "skip",
		"triage.skipReason": `${skipReason} (gave up after ${MAX_ATTEMPTS} tries)`,
	};
}
