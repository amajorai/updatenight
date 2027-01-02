/**
 * What the admin pages and the scheduler call to make and send issues:
 * make the next draft, start or stop a send, preview an issue, and pick up
 * sends a restart left behind. A send runs in the background of the server
 * (send-loop.ts); this file only decides whether it may start.
 *
 * Nothing reaches a reader unless NEWSLETTER_SEND_ENABLED and
 * NEWSLETTER_PUBLIC_ENABLED are true, a provider is set and the token secret
 * is usable (automation.ts).
 */
import { serverStop } from "@updatenight/config/server-stop";
import { readNewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import type {
	IssueBanner,
	IssueContent,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { errorText } from "../error-text.ts";
import { readSettings, sendBlockers } from "./automation.ts";
import { sampleContent } from "./for-you-content.ts";
import { forYouWriter } from "./for-you-store.ts";
import { FOR_YOU_SWITCH_OFF, forYouEnabled } from "./for-you-switch.ts";
import { type BuildIssueResult, buildIssue } from "./issue.ts";
import { plainLinks } from "./links.ts";
import { newsletterProvider } from "./provider.ts";
import { nextPeriod } from "./schedule.ts";
import { NewsletterSendError } from "./send-error.ts";
import {
	runIssueSend,
	type SendLoopDeps,
	type SendRunResult,
} from "./send-loop.ts";
import { mayRestartHalted } from "./send-rules.ts";
import type { SendStore } from "./send-store.ts";
import { mongoSendStore } from "./send-store-mongo.ts";
import { renderIssue } from "./template.ts";

// The readers, the stats and the admin pages read the plan rule from the
// run module, as the brief names it; it lives with the recipient rules.
export { dailyIncluded } from "./recipients.ts";

type Env = Record<string, string | undefined>;

export interface RunDeps {
	env: Env;
	log: (line: string) => void;
	now: () => Date;
	sleep: (ms: number) => Promise<void>;
	store: SendStore;
}

function runDeps(overrides: Partial<RunDeps> = {}): RunDeps {
	return {
		env: process.env,
		log: (line) => console.info(`[newsletter] ${line}`),
		now: () => new Date(),
		sleep: serverStop.sleep,
		store: mongoSendStore,
		...overrides,
	};
}

/** The sends this process runs right now, by issue id. */
const running = new Map<string, Promise<SendRunResult>>();

/** Whether this process is sending the issue right now. */
export function isSending(issueId: string): boolean {
	return running.has(issueId);
}

/** What one run needs, or why it cannot run (a plain message). */
function loopDeps(deps: RunDeps): SendLoopDeps | string {
	const blockers = sendBlockers(deps.env);
	const read = readSettings(deps.env);
	const keys = readNewsletterTokenKeys(deps.env);
	const provider = newsletterProvider(deps.env);
	if (blockers.length > 0 || !read.ok || !keys || !provider) {
		return blockers.join("; ");
	}
	return {
		store: deps.store,
		provider,
		keys,
		settings: read.settings,
		clock: deps.now,
		sleep: deps.sleep,
		stopping: serverStop.stopping,
		log: deps.log,
		...(forYouEnabled(deps.env) ? { forYou: forYouWriter } : {}),
	};
}

/**
 * Starts a run of an issue in the background unless this process runs it
 * already. The run itself takes the issue's lock, so a run on another
 * server is never doubled either.
 */
function launch(issueId: string, loop: SendLoopDeps): Promise<SendRunResult> {
	const current = running.get(issueId);
	if (current) {
		return current;
	}
	const work = serverStop
		.hold("newsletter", () => runIssueSend(issueId, loop))
		.catch((error: unknown): SendRunResult => {
			loop.log(`newsletter send failed: ${errorText(error, 300)}`);
			return { outcome: "paused", sent: 0, failed: 0, dropped: 0 };
		})
		.finally(() => {
			running.delete(issueId);
		});
	running.set(issueId, work);
	return work;
}

/** Makes (or with replaceDraft remakes) the draft of the NEXT send of a kind. */
export async function ensureIssueDraft(
	kind: NewsletterKind,
	options: { now?: Date; replaceDraft?: boolean } = {}
): Promise<BuildIssueResult> {
	if (kind === "for-you" && !forYouEnabled()) {
		throw new NewsletterSendError(FOR_YOU_SWITCH_OFF);
	}
	const read = readSettings(process.env);
	if (!read.ok) {
		throw new NewsletterSendError(read.error);
	}
	const now = options.now ?? new Date();
	return await buildIssue({
		now,
		period: nextPeriod(kind, read.settings, now),
		replaceDraft: options.replaceDraft,
		settings: read.settings,
	});
}

/** Why an issue in this state cannot start, or null when it can. */
function startRefusal(issue: {
	haltReason: string | null;
	status: string;
}): string | null {
	switch (issue.status) {
		case "draft":
			return null;
		case "halted":
			return mayRestartHalted(issue.haltReason)
				? null
				: `It was stopped for the list's health and is not sent again: ${issue.haltReason}`;
		case "sent":
			return "It was sent already";
		case "skipped":
			return "It was skipped: it had too few picks to send";
		default:
			return null;
	}
}

/** Starts sending an issue to its readers in the background. */
export async function startIssueSend(
	issueId: string,
	overrides: Partial<RunDeps> = {}
): Promise<{ reason?: string; started: boolean }> {
	const deps = runDeps(overrides);
	const loop = loopDeps(deps);
	if (typeof loop === "string") {
		return { started: false, reason: loop };
	}
	const issue = await deps.store.loadIssue(issueId);
	if (!issue) {
		return { started: false, reason: "There is no such issue" };
	}
	if (issue.kind === "for-you" && !loop.forYou) {
		return { started: false, reason: FOR_YOU_SWITCH_OFF };
	}
	const refusal = startRefusal(issue);
	if (refusal) {
		return { started: false, reason: refusal };
	}
	if (issue.status === "sending") {
		if (isSending(issueId)) {
			return { started: false, reason: "It is already going out" };
		}
	} else if (!(await deps.store.beginSend(issueId, issue.status, deps.now()))) {
		return { started: false, reason: "It changed in the meantime, reload it" };
	}
	launch(issueId, loop);
	return { started: true };
}

/** Stops an issue that is going out; a draft stays a draft. */
export function haltIssue(
	issueId: string,
	reason: string,
	overrides: Partial<RunDeps> = {}
): Promise<boolean> {
	return runDeps(overrides).store.haltIssue(issueId, reason);
}

/**
 * Picks up the sends no server holds: after a restart, or after a run that
 * paused because the provider kept failing. Answers the issue ids started.
 */
export async function resumeSends(
	overrides: Partial<RunDeps> = {}
): Promise<string[]> {
	const deps = runDeps(overrides);
	const loop = loopDeps(deps);
	if (typeof loop === "string") {
		return [];
	}
	const started: string[] = [];
	for (const issueId of await deps.store.resumableIssueIds(deps.now())) {
		if (!isSending(issueId)) {
			launch(issueId, loop);
			started.push(issueId);
		}
	}
	return started;
}

/** Waits for every send this process runs; for the command line and tests. */
export async function settleSends(): Promise<SendRunResult[]> {
	return await Promise.all(running.values());
}

/** The html of an issue with plain (untracked) links, for the admin preview. */
export async function previewIssueHtml(
	issue: {
		banner?: IssueBanner;
		content: IssueContent;
		kind: NewsletterKind;
		periodKey: string;
		slug: string;
	},
	env: Env = process.env
): Promise<string> {
	const read = readSettings(env);
	if (!read.ok) {
		throw new NewsletterSendError(read.error);
	}
	const rendered = await renderIssue(
		issue.kind === "for-you"
			? { ...issue, content: sampleContent(issue.content) }
			: issue,
		plainLinks(read.settings, issue.slug)
	);
	return rendered.html;
}
