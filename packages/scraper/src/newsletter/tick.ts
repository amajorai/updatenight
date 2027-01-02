/**
 * The newsletter's clock. On each tick, for each kind:
 *
 * - With NEWSLETTER_ENABLED it makes the draft of the next send a little
 *   ahead of time (DRAFT_LEAD_MS), so an admin can read and edit it, and
 *   makes the draft of the send that is due if there is none yet.
 * - When the send path is open (automation.ts) it starts the due draft,
 *   picks up sends that a restart or a failing provider left behind, and
 *   sends a batch of the confirmation emails that import runs queued.
 *
 * Off unless NEWSLETTER_ENABLED or NEWSLETTER_SEND_ENABLED is true. A wrong
 * setting is logged once and the timer stays off. This file holds the rules
 * only; scheduler.ts runs them on the database under the lease.
 */

import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import type {
	IssueStatus,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { NEWSLETTER_KINDS } from "@updatenight/types/newsletter";
import { errorText } from "../error-text.ts";
import { readSettings, sendBlockers } from "./automation.ts";
import type { NewsletterSettings } from "./config.ts";
import { forYouEnabled } from "./for-you-switch.ts";
import type { BuildIssueInput, BuildIssueResult } from "./issue.ts";
import {
	duePeriod,
	HOUR_MS,
	type IssuePeriod,
	nextPeriod,
	SEND_GRACE_MS,
} from "./schedule.ts";

type Env = Record<string, string | undefined>;

/** How often the server looks whether something is due. */
export const NEWSLETTER_TICK_MS = 5 * 60 * 1000;
/** Wait after server start before the first look, so a deploy settles. */
export const NEWSLETTER_FIRST_TICK_MS = 60 * 1000;

/**
 * How late a due send may be before the team is told. A send that has not
 * started by then is stuck (a switch is off, the build failed, the provider
 * refuses); one that started but is still going after the longer time has
 * stalled. The tick keeps retrying either way until the grace period ends
 * (SEND_GRACE_MS), and alerts again on every look, which the caller limits.
 */
export const OVERDUE_MS = {
	notStarted: 30 * 60 * 1000,
	stillSending: 6 * HOUR_MS,
} as const;

/** The issue states that need nothing more from the schedule. */
const SETTLED: ReadonlySet<IssueStatus> = new Set<IssueStatus>([
	"sent",
	"skipped",
]);

/** Why a due send is overdue at `now`, or null when it is on time. */
export function overdueReason(
	period: IssuePeriod,
	status: IssueStatus | null,
	now: Date
): string | null {
	if (status && SETTLED.has(status)) {
		return null;
	}
	const late = now.getTime() - period.scheduledAt.getTime();
	if (status === "sending") {
		return late > OVERDUE_MS.stillSending
			? `it is still going out ${Math.round(late / HOUR_MS)} hours after its time`
			: null;
	}
	if (late <= OVERDUE_MS.notStarted) {
		return null;
	}
	const minutes = Math.round(late / 60_000);
	return `it has not gone out ${minutes} minutes after its time (state: ${status ?? "no issue made"})`;
}

/**
 * How long before its send a draft is made. The weekly a day ahead, so the
 * owner can read it; the daily an hour ahead, so it misses little news. For
 * You an hour ahead too: its draft is a list of picks with nothing to edit.
 */
export const DRAFT_LEAD_MS: Record<NewsletterKind, number> = {
	weekly: 24 * HOUR_MS,
	daily: HOUR_MS,
	"for-you": HOUR_MS,
};

/**
 * The kinds the tick makes and sends. The daily digest only while a paid
 * plan sells it (DAILY_DIGEST_SOLD), so no daily draft is built for nobody,
 * and For You only while its switch is on (for-you-switch.ts).
 */
export function tickKinds(
	sold: boolean = DAILY_DIGEST_SOLD,
	forYou = false
): readonly NewsletterKind[] {
	return NEWSLETTER_KINDS.filter(
		(kind) =>
			kind === "weekly" ||
			(kind === "daily" && sold) ||
			(kind === "for-you" && forYou)
	);
}

export interface TickIssue {
	id: string;
	status: IssueStatus;
	/** When the issue was last written. */
	updatedAt?: Date;
}

export interface TickDeps {
	/**
	 * Tells the team something went wrong (an overdue send). The caller
	 * limits how often the same alert goes out; left out, it is only logged.
	 */
	alert?: (subject: string, text: string) => void;
	build: (input: BuildIssueInput) => Promise<BuildIssueResult>;
	/** Sends a batch of queued import confirmations; answers how many went. */
	confirmImports: () => Promise<number>;
	findIssue: (
		kind: NewsletterKind,
		periodKey: string
	) => Promise<TickIssue | null>;
	/** The kinds to look at; tickKinds of the settings when left out. */
	kinds?: readonly NewsletterKind[];
	log: (line: string) => void;
	/**
	 * Starts making the banners that issues still miss, in the background. It
	 * comes after every send of the tick, which neither waits for it nor ends
	 * with it.
	 */
	makeBanners?: () => void;
	resume: () => Promise<string[]>;
	start: (issueId: string) => Promise<{ reason?: string; started: boolean }>;
}

export interface TickReport {
	/** Confirmation emails of import runs sent by this tick. */
	importConfirmations: number;
	/** Drafts made by this tick, by slug. */
	made: string[];
	/** Sends picked up again, by issue id. */
	resumed: string[];
	/** Due periods with too few picks, stored as skipped, by slug. */
	skippedEmpty: string[];
	/** Sends started, by slug. */
	started: string[];
}

/**
 * Whether the period was skipped for too few picks before its send was due.
 * What came in since may fill it, so it is looked at once more. That look
 * writes the issue again, which moves `updatedAt` past the send time.
 */
function skippedTooEarly(
	issue: TickIssue,
	period: IssuePeriod,
	now: Date
): boolean {
	return (
		issue.status === "skipped" &&
		issue.updatedAt !== undefined &&
		issue.updatedAt < period.scheduledAt &&
		period.scheduledAt <= now
	);
}

/** Makes the issue of a period when it has none; answers it as stored. */
async function draftOf(
	period: IssuePeriod,
	input: { now: Date; settings: NewsletterSettings },
	deps: TickDeps,
	report: TickReport
): Promise<TickIssue | null> {
	const found = await deps.findIssue(period.kind, period.periodKey);
	const again = found !== null && skippedTooEarly(found, period, input.now);
	if (found && !again) {
		return found;
	}
	const built = await deps.build({
		...input,
		period,
		...(again ? { replaceSkipped: true } : {}),
	});
	if (built.status === "made") {
		report.made.push(period.slug);
	} else if (built.status === "empty") {
		report.skippedEmpty.push(period.slug);
	}
	return await deps.findIssue(period.kind, period.periodKey);
}

interface KindTick {
	deps: TickDeps;
	now: Date;
	report: TickReport;
	sendOpen: boolean;
	settings: NewsletterSettings;
}

/** The due send of a kind: made when missing, started when it may go. */
async function tickDue(kind: NewsletterKind, tick: KindTick): Promise<void> {
	const { deps, now, report, settings } = tick;
	const due = duePeriod(kind, settings, now);
	if (!due) {
		return;
	}
	const issue = await draftOf(due, { now, settings }, deps, report);
	if (!(tick.sendOpen && issue?.status === "draft")) {
		return;
	}
	const result = await deps.start(issue.id);
	if (result.started) {
		report.started.push(due.slug);
	} else {
		deps.log(`newsletter ${due.slug}: not started, ${result.reason}`);
	}
}

/** Alerts the team when the due send of a kind is overdue. */
async function checkOverdue(
	kind: NewsletterKind,
	tick: KindTick,
	blockers: string[]
): Promise<void> {
	const { deps, now, settings } = tick;
	const due = duePeriod(kind, settings, now);
	if (!due) {
		return;
	}
	const issue = await deps.findIssue(due.kind, due.periodKey);
	const reason = overdueReason(due, issue?.status ?? null, now);
	if (!reason) {
		return;
	}
	const why = blockers.length > 0 ? ` Blocked by: ${blockers.join("; ")}.` : "";
	const text = `The ${kind} newsletter ${due.slug} was due at ${due.scheduledAt.toISOString()}: ${reason}.${why} The server retries every ${NEWSLETTER_TICK_MS / 60_000} minutes until ${new Date(due.scheduledAt.getTime() + SEND_GRACE_MS[kind]).toISOString()}.`;
	deps.log(`newsletter ALERT: ${text}`);
	deps.alert?.(`Newsletter ${due.slug} is overdue`, text);
}

/** One line of what a tick did, or null when it did nothing. */
export function tickSummary(report: TickReport): string | null {
	const parts: string[] = [];
	const add = (label: string, values: string[]) => {
		if (values.length > 0) {
			parts.push(`${label} ${values.join(", ")}`);
		}
	};
	add("drafts made", report.made);
	add("skipped for too few picks", report.skippedEmpty);
	add("sends started", report.started);
	add("sends resumed", report.resumed);
	if (report.importConfirmations > 0) {
		parts.push(`import confirmations sent ${report.importConfirmations}`);
	}
	return parts.length > 0 ? `newsletter tick: ${parts.join("; ")}` : null;
}

/** The next send of a kind: its draft, once it is close enough. */
async function tickNext(kind: NewsletterKind, tick: KindTick): Promise<void> {
	const { deps, now, report, settings } = tick;
	const next = nextPeriod(kind, settings, now);
	if (next.scheduledAt.getTime() - now.getTime() <= DRAFT_LEAD_MS[kind]) {
		await draftOf(next, { now, settings }, deps, report);
	}
}

/** Runs one step. A failure is kept, so the steps after it still run. */
async function attempt(
	failures: string[],
	step: string,
	work: () => Promise<void>
): Promise<void> {
	try {
		await work();
	} catch (error) {
		failures.push(`${step}: ${errorText(error, 150)}`);
	}
}

/**
 * One look at the clock. The caller holds the lease. A step that fails does
 * not stop the others; the tick throws at the end, so the team hears of it.
 */
export async function runNewsletterTick(
	now: Date,
	env: Env,
	deps: TickDeps
): Promise<TickReport> {
	const report: TickReport = {
		importConfirmations: 0,
		made: [],
		resumed: [],
		skippedEmpty: [],
		started: [],
	};
	const read = readSettings(env);
	if (!read.ok) {
		deps.log(`newsletter: nothing done, ${read.error}`);
		return report;
	}
	const tick: KindTick = {
		deps,
		now,
		report,
		settings: read.settings,
		sendOpen: sendBlockers(env).length === 0,
	};
	const kinds = deps.kinds ?? tickKinds(DAILY_DIGEST_SOLD, forYouEnabled(env));
	const failures: string[] = [];
	if (read.settings.enabled) {
		for (const kind of kinds) {
			await attempt(failures, `${kind} due`, () => tickDue(kind, tick));
			await attempt(failures, `${kind} next`, () => tickNext(kind, tick));
		}
	}
	if (tick.sendOpen) {
		await attempt(failures, "resume", async () => {
			report.resumed = await deps.resume();
		});
		await attempt(failures, "import confirmations", async () => {
			report.importConfirmations = await deps.confirmImports();
		});
	}
	if (read.settings.enabled) {
		const blockers = sendBlockers(env);
		for (const kind of kinds) {
			await attempt(failures, `${kind} overdue check`, () =>
				checkOverdue(kind, tick, blockers)
			);
		}
	}
	const summary = tickSummary(report);
	if (summary) {
		deps.log(summary);
	}
	if (read.settings.enabled) {
		deps.makeBanners?.();
	}
	if (failures.length > 0) {
		throw new Error(failures.join("; "));
	}
	return report;
}

export interface NewsletterSchedulerDeps {
	/** Tells the team a tick failed; the caller limits repeats. */
	alert?: (subject: string, text: string) => void;
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	setTimer: (work: () => void, ms: number) => { unref?: () => void };
	/** One tick: newsletterTick on the database in the server. */
	tick: () => Promise<unknown>;
}

export interface NewsletterScheduler {
	stop: () => void;
	tick: () => Promise<void>;
}

/** Starts the tick timer; null when the newsletter is off. */
export function startTickTimer(
	source: Env,
	deps: NewsletterSchedulerDeps
): NewsletterScheduler | null {
	const read = readSettings(source);
	if (!read.ok) {
		deps.log(`newsletter: scheduler off, ${read.error}`);
		return null;
	}
	if (!(read.settings.enabled || read.settings.sendEnabled)) {
		return null;
	}
	const work = deps.tick;
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			await work();
		} catch (error) {
			const text = errorText(error, 300);
			deps.log(`newsletter: tick failed, ${text}`);
			deps.alert?.(
				"Newsletter tick failed",
				`A newsletter tick failed and is retried in ${NEWSLETTER_TICK_MS / 60_000} minutes: ${text}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(NEWSLETTER_TICK_MS));
		}, ms);
		handle.unref?.();
		timer = handle;
	};
	schedule(NEWSLETTER_FIRST_TICK_MS);
	const nextWeekly = nextPeriod("weekly", read.settings, new Date());
	deps.log(
		`newsletter: scheduler on (drafts ${read.settings.enabled ? "on" : "off"}, sending ${read.settings.sendEnabled ? "on" : "off"}), next weekly ${nextWeekly.slug} at ${nextWeekly.scheduledAt.toISOString()}`
	);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}
