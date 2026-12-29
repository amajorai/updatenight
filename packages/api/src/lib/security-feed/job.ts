import type { SecurityFeedConfig } from "./config.ts";
import {
	type AdvisoryPage,
	advisoriesUrl,
	fetchAdvisoryPage,
} from "./github-advisories.ts";
import { type ExploitedAnswer, fetchExploited } from "./known-exploited.ts";
import { type SecurityFeedStore, securityFeedStore } from "./store.ts";

/**
 * One run of the security feed: store the advisories changed since the last
 * run, mark the ones used in real attacks, and work out which directory
 * entries they are about. Every step may be repeated: advisories are stored
 * by their id, and the cursor moves only after its page is stored. A lease
 * in the database keeps a second server from doing the same work.
 */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** How far back the very first run looks. */
export const FIRST_LOOK_MS = 30 * DAY_MS;
/** The wait once everything is stored. */
export const CAUGHT_UP_MS = 3 * HOUR_MS;
/** The wait while there is more to read, or after a failure. */
export const BEHIND_MS = HOUR_MS;
/** The longest wait a limit of the source may ask for. */
const MAX_WAIT_MS = 6 * HOUR_MS;
/** A run starts no new page after this time, well before its lease ends. */
const READ_MS = 10 * 60 * 1000;

export interface SecurityFeedDeps {
	exploited: (etag: string | null) => Promise<ExploitedAnswer>;
	log: (line: string) => void;
	maxPages: number;
	now: () => number;
	page: (url: string) => Promise<AdvisoryPage>;
	store: SecurityFeedStore;
}

export interface SecurityFeedRun {
	/** "waiting" when the feed is not due or another server is at it. */
	outcome: "behind" | "caught-up" | "failed" | "waiting";
	stored: number;
}

interface ReadResult {
	outcome: "behind" | "caught-up" | "failed";
	/** When the source answers again, if it said so. */
	retryAt: Date | null;
	stored: number;
}

/** Reads and stores page after page, from the cursor on. */
async function readAdvisories(
	{ log, maxPages, now, page: fetchPage, store }: SecurityFeedDeps,
	leaseId: string,
	start: Date
): Promise<ReadResult> {
	const stopAt = now() + READ_MS;
	let cursor = start;
	let stored = 0;
	let url: string | null = advisoriesUrl(start);
	for (let count = 0; url && count < maxPages && now() < stopAt; count += 1) {
		const page: AdvisoryPage = await fetchPage(url);
		if (!page.ok) {
			log(page.reason);
			return { outcome: "failed", retryAt: page.retryAt, stored };
		}
		if (page.skipped > 0) {
			log(`${page.skipped} advisories could not be read`);
		}
		await store.saveAdvisories(page.advisories);
		stored += page.advisories.length;
		const last = page.advisories.at(-1)?.updatedAt;
		if (last && last > cursor) {
			cursor = last;
			if (!(await store.saveCursor(leaseId, cursor))) {
				log("another server took over");
				return { outcome: "failed", retryAt: null, stored };
			}
		}
		url = page.next;
	}
	if (!url) {
		return { outcome: "caught-up", retryAt: null, stored };
	}
	if (cursor.getTime() === start.getTime()) {
		// A whole run of pages with one and the same time: step over it, or the
		// next run would read the same pages again.
		log(`more advisories than one run can read at ${start.toISOString()}`);
		await store.saveCursor(leaseId, new Date(start.getTime() + 1000));
	}
	return { outcome: "behind", retryAt: null, stored };
}

/** Marks the advisories whose CVE number is on the list of CISA. */
async function markExploited(
	{ exploited, log, store }: SecurityFeedDeps,
	leaseId: string
): Promise<void> {
	const before = await store.exploitedList();
	const answer = await exploited(before.etag);
	if (answer.status === "failed") {
		log(answer.reason);
	}
	if (answer.status === "changed") {
		await store.saveExploitedList(leaseId, answer);
	}
	const ids = answer.status === "changed" ? answer.ids : before.ids;
	if (ids.length > 0) {
		await store.markExploited(ids);
	}
}

function nextRun(
	{ outcome, retryAt }: Pick<ReadResult, "outcome" | "retryAt">,
	now: number
): Date {
	const wait = outcome === "caught-up" ? CAUGHT_UP_MS : BEHIND_MS;
	const asked = retryAt ? retryAt.getTime() - now : 0;
	return new Date(now + Math.min(Math.max(wait, asked), MAX_WAIT_MS));
}

/** One run, when the feed is due and no other server is at it. */
export async function runSecurityFeed(
	deps: SecurityFeedDeps
): Promise<SecurityFeedRun> {
	const { now, store } = deps;
	const startedAt = new Date(now());
	const lease = await store.claim(startedAt);
	if (!lease) {
		return { outcome: "waiting", stored: 0 };
	}
	let result: ReadResult = { outcome: "failed", retryAt: null, stored: 0 };
	try {
		const start = lease.cursor ?? new Date(startedAt.getTime() - FIRST_LOOK_MS);
		const read = await readAdvisories(deps, lease.id, start);
		await markExploited(deps, lease.id);
		await store.matchEntries(startedAt);
		result = read;
	} finally {
		await store.release(lease.id, {
			nextAt: nextRun(result, now()),
			outcome: result.outcome,
		});
	}
	return { outcome: result.outcome, stored: result.stored };
}

/** The run with the real sources and database. */
export function checkSecurityFeed(
	config: SecurityFeedConfig,
	log: (line: string) => void
): Promise<SecurityFeedRun> {
	return runSecurityFeed({
		exploited: (etag) => fetchExploited(etag),
		log,
		maxPages: config.maxPages,
		now: Date.now,
		page: (url) => fetchAdvisoryPage(url, config.token),
		store: securityFeedStore,
	});
}
