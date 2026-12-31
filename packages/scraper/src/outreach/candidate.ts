/**
 * Picks the next email to send: a due follow-up first, then the oldest
 * queued first email. Each candidate passes every check again right
 * before sending; one that fails is stopped or rejected with its reason
 * (shown in the admin view), one that only has to wait is left queued.
 */
import { emailDomain } from "./address.ts";
import {
	exclusionReason,
	MX_FAILED_REASON,
	mailDomainRejection,
	pageIsGone,
	recheckSource,
	sourceIsStale,
} from "./checks.ts";
import type { SendDeps } from "./run-send.ts";
import { segmentBlock } from "./segments.ts";
import { type Rendered, renderFirst, renderFollowUp } from "./templates.ts";
import type { OutreachState, OutreachTarget } from "./types.ts";

const FOLLOW_UP_BATCH = 25;
const QUEUE_BATCH = 50;
/** Reasons a queued target waits rather than being rejected. */
const WAIT_REASONS = new Set([
	"domain contacted in the last 30 days",
	MX_FAILED_REASON,
]);

/** Our own site does not answer: no candidate can be checked right now. */
class SiteAwayError extends Error {}

export interface Candidate {
	kind: "first" | "followup";
	rendered: Extract<Rendered, { ok: true }>;
	target: OutreachTarget;
}

interface PickOptions {
	allows: (target: OutreachTarget) => boolean;
	followUpBefore: Date;
	now: Date;
	state: OutreachState;
}

/** Why the directory facts behind this email are no longer true, or null. */
async function factsReason(
	deps: SendDeps,
	target: OutreachTarget
): Promise<string | null> {
	if (target.segment === "P1") {
		const entry = target.entryId
			? await deps.directory.entryById(target.entryId)
			: null;
		if (!entry?.published) {
			return "entry no longer listed";
		}
		if (entry.claimed) {
			return "entry has been claimed";
		}
	}
	if (target.segment === "P2") {
		const listed = await deps.directory.isListed({
			domain: target.domain,
			name: target.project,
		});
		if (listed) {
			return "project is now listed";
		}
	}
	const page = target.segment === "P1" ? target.listingUrl : target.categoryUrl;
	if (page && (target.segment === "P1" || target.segment === "P2")) {
		try {
			await deps.pages.read(page);
		} catch (error) {
			if (!pageIsGone(error)) {
				throw new SiteAwayError();
			}
			return "linked Update Night page does not answer 200";
		}
	}
	return null;
}

async function stopFollowUp(
	deps: SendDeps,
	target: OutreachTarget,
	reason: string
): Promise<void> {
	await deps.store.updateTarget(target.id, {
		status: "done",
		rejectReason: reason,
	});
	await deps.store.logEvent(
		"follow-up-skipped",
		`${target.emailMasked}: ${reason}`
	);
}

async function rejectFirst(
	deps: SendDeps,
	target: OutreachTarget,
	reason: string
): Promise<void> {
	// A rejected address is kept only masked: it will not be emailed.
	await deps.store.updateTarget(target.id, {
		status: "rejected",
		rejectReason: reason,
		email: target.emailMasked,
	});
	await deps.store.logEvent(
		"first-skipped",
		`${target.emailMasked}: ${reason}`
	);
}

async function followUpCandidate(
	deps: SendDeps,
	target: OutreachTarget,
	options: PickOptions
): Promise<Candidate | null> {
	if (await deps.store.hasHumanReply(target.id)) {
		await stopFollowUp(deps, target, "they replied");
		return null;
	}
	const excluded = await exclusionReason(deps.store, options.state, {
		domain: target.domain,
		email: target.email,
		emailHash: target.emailHash,
		firstEmail: false,
		now: options.now,
	});
	const reason = excluded ?? (await factsReason(deps, target));
	if (reason) {
		await stopFollowUp(deps, target, reason);
		return null;
	}
	const rendered = renderFollowUp(target, {
		siteUrl: deps.config.publicSiteUrl,
	});
	if (!rendered.ok) {
		await stopFollowUp(deps, target, rendered.reason);
		return null;
	}
	return { kind: "followup", rendered, target };
}

async function firstCandidate(
	deps: SendDeps,
	target: OutreachTarget,
	options: PickOptions
): Promise<Candidate | null> {
	const excluded = await exclusionReason(deps.store, options.state, {
		domain: emailDomain(target.email),
		email: target.email,
		emailHash: target.emailHash,
		firstEmail: true,
		now: options.now,
	});
	const reason =
		excluded ??
		(await mailDomainRejection(target.email, deps.mx)) ??
		(await factsReason(deps, target));
	if (reason && WAIT_REASONS.has(reason)) {
		return null;
	}
	if (reason) {
		await rejectFirst(deps, target, reason);
		return null;
	}
	if (sourceIsStale(target.emailReadAt, options.now)) {
		const source = await recheckSource(deps.pages, {
			email: target.email,
			sourceText: target.emailSourceText,
			sourceUrl: target.emailSourceUrl,
		});
		if (!source.ok && source.later) {
			return null;
		}
		if (!source.ok) {
			await rejectFirst(deps, target, source.reason);
			return null;
		}
		await deps.store.updateTarget(target.id, { emailReadAt: options.now });
	}
	const rendered = renderFirst(target, { siteUrl: deps.config.publicSiteUrl });
	if (!rendered.ok) {
		await rejectFirst(deps, target, rendered.reason);
		return null;
	}
	return { kind: "first", rendered, target };
}

/**
 * The next email that may go now, or null. While our own site is away
 * nothing goes, and no target is stopped or rejected for it.
 */
export async function pickCandidate(
	deps: SendDeps,
	options: PickOptions
): Promise<Candidate | null> {
	try {
		return await nextCandidate(deps, options);
	} catch (error) {
		if (error instanceof SiteAwayError) {
			return null;
		}
		throw error;
	}
}

async function nextCandidate(
	deps: SendDeps,
	options: PickOptions
): Promise<Candidate | null> {
	const sendable = (target: OutreachTarget) =>
		options.allows(target) &&
		segmentBlock(target.segment, options.now, options.state) === null;
	// A follow-up waits while a reply that could be about it needs a person.
	const followUps = await deps.store.listFollowUpsDue(
		options.followUpBefore,
		FOLLOW_UP_BATCH,
		await deps.store.heldTargetIds()
	);
	for (const target of followUps.filter(sendable)) {
		const candidate = await followUpCandidate(deps, target, options);
		if (candidate) {
			return candidate;
		}
	}
	const queued = await deps.store.listQueued(QUEUE_BATCH);
	for (const target of queued.filter(sendable)) {
		const candidate = await firstCandidate(deps, target, options);
		if (candidate) {
			return candidate;
		}
	}
	return null;
}
