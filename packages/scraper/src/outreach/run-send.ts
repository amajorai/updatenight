/**
 * One tick of the outreach sender: at most one email per tick, spaced 3
 * to 9 minutes apart. Nothing goes unless the kill switch is on, sending
 * is not paused, the useSend secrets and the opt-out link exist, it is
 * not the holiday pause, every cap and ceiling has room, the segment may
 * send, the recipient is in their send window, and the address passes
 * every check again.
 */
import { maskAddresses } from "./address.ts";
import { type Candidate, pickCandidate } from "./candidate.ts";
import {
	capBlock,
	nextRampStep,
	segmentHasRoom,
	sendSpacingMs,
} from "./caps.ts";
import type { PageReader } from "./checks.ts";
import {
	DAY_MS,
	FOLLOW_UP_MIN_DAYS,
	type OutreachRuntimeConfig,
} from "./config.ts";
import { readSendCounts } from "./counts.ts";
import type { OutreachDirectory } from "./directory.ts";
import { killSwitchReason } from "./kill-switch.ts";
import type { MxResolver } from "./mx.ts";
import { OPT_OUT_MISSING_REASON, optOutHeaders } from "./opt-out.ts";
import { enforceAutoPause } from "./pause-check.ts";
import { inSendWindow } from "./send-window.ts";
import type { OutreachStore, TargetPatch } from "./store.ts";
import { inHolidayPause, sgtDayKey, startOfSgtDay } from "./time.ts";
import { countAsSent, wasRefused, wasTaken } from "./unanswered.ts";
import { type MailProvider, UseSendError } from "./usesend.ts";

export interface SendDeps {
	config: OutreachRuntimeConfig;
	directory: OutreachDirectory;
	mx?: MxResolver;
	now: () => Date;
	/** Lease owner id of this process. */
	owner: string;
	pages: PageReader;
	/** Null when the useSend secrets are not set: nothing is sent. */
	provider: MailProvider | null;
	random?: () => number;
	store: OutreachStore;
}

export type TickResult =
	| { reason: string; sent: false }
	| {
			kind: "first" | "followup";
			masked: string;
			sent: true;
			templateId: string;
	  };

const LEASE_MS = 2 * 60 * 1000;
/** useSend refused this one email (bad request). */
const REFUSED_FOR_GOOD = 400;

function afterSend(
	kind: "first" | "followup",
	suppressed: boolean,
	now: Date,
	providerId: string
): TargetPatch {
	if (suppressed) {
		return {
			askedAt: null,
			rejectReason: "suppressed at useSend",
			status: "stopped",
		};
	}
	return kind === "first"
		? {
				askedAt: null,
				firstProviderId: providerId,
				firstSentAt: now,
				status: "contacted",
			}
		: { askedAt: null, followUpSentAt: now, status: "done" };
}

async function refreshRamp(store: OutreachStore, now: Date): Promise<number> {
	const state = await store.getState();
	const today = sgtDayKey(now);
	if (!state.rampStepSince) {
		return state.rampStep;
	}
	const weekStart = new Date(startOfSgtDay(now).getTime() - 7 * DAY_MS);
	const [sent, bounced, complaints] = await Promise.all(
		(
			[
				["sent", "delivered", "bounced", "complained"],
				["bounced"],
				["complained"],
			] as const
		).map((statuses) =>
			store.countMessages({
				since: weekStart,
				kinds: ["first", "followup"],
				statuses: [...statuses],
			})
		)
	);
	const step = nextRampStep({
		rampStep: state.rampStep,
		rampStepSince: state.rampStepSince,
		today,
		week: {
			sent: sent ?? 0,
			bounced: bounced ?? 0,
			complaints: complaints ?? 0,
		},
	});
	if (step !== state.rampStep) {
		await store.updateState({ rampStep: step, rampStepSince: today });
		await store.logEvent(
			"ramp-step",
			`daily cap step ${step + 1} from ${today}`
		);
	}
	return step;
}

/** Why nothing may be sent right now, or null when a send may go. */
async function gateReason(deps: SendDeps, now: Date): Promise<string | null> {
	const state = await deps.store.getState();
	const switched = killSwitchReason(deps.config, state);
	if (switched) {
		return switched;
	}
	if (state.paused) {
		return `paused: ${state.pauseReason ?? "no reason"}`;
	}
	if (!deps.provider) {
		return "useSend secrets are not set";
	}
	if (!deps.config.optOut) {
		return OPT_OUT_MISSING_REASON;
	}
	if (inHolidayPause(now)) {
		return "holiday pause (24 Dec to 3 Jan)";
	}
	if (state.nextSendAt && state.nextSendAt.getTime() > now.getTime()) {
		return "waiting for the send spacing";
	}
	const paused = await enforceAutoPause(deps.store, now);
	return paused ? `auto-paused: ${paused}` : null;
}

export async function runSendTick(deps: SendDeps): Promise<TickResult> {
	const now = deps.now();
	const blocked = await gateReason(deps, now);
	if (blocked) {
		return { sent: false, reason: blocked };
	}
	const rampStep = await refreshRamp(deps.store, now);
	const counts = await readSendCounts(deps.store, now);
	const capped = capBlock(counts, rampStep);
	if (capped) {
		return { sent: false, reason: capped };
	}
	const state = await deps.store.getState();
	const candidate = await pickCandidate(deps, {
		now,
		state,
		allows: (target) =>
			segmentHasRoom(target.segment, counts, rampStep) &&
			inSendWindow(now, target),
		followUpBefore: new Date(now.getTime() - FOLLOW_UP_MIN_DAYS * DAY_MS),
	});
	if (!candidate) {
		return { sent: false, reason: "nothing due in its send window" };
	}
	if (
		!(await deps.store.acquireLease(
			deps.owner,
			new Date(now.getTime() + LEASE_MS),
			now
		))
	) {
		return { sent: false, reason: "another server holds the send lease" };
	}
	try {
		return await sendOne(deps, candidate, now);
	} finally {
		await deps.store.releaseLease(deps.owner);
	}
}

function refusedForGood(error: unknown): error is UseSendError {
	return error instanceof UseSendError && error.status === REFUSED_FOR_GOOD;
}

/** Settles a target after a send that ended in an error. */
async function settleFailure(
	store: OutreachStore,
	{ kind, rendered, target }: Candidate,
	tries: { before: Date | null; now: Date },
	error: unknown
): Promise<void> {
	if (wasTaken(error) || (tries.before && refusedForGood(error))) {
		const askedAt = tries.before ?? tries.now;
		await countAsSent(store, { askedAt, kind, rendered, target });
		return;
	}
	// Without a clear no, or after an earlier try, the email may be out.
	if (tries.before || !wasRefused(error)) {
		return;
	}
	await store.updateTarget(target.id, { askedAt: null });
	if (refusedForGood(error)) {
		await store.updateTarget(target.id, {
			status: kind === "first" ? "rejected" : "done",
			rejectReason: `useSend refused: ${error.code}`,
		});
	}
}

async function sendOne(
	deps: SendDeps,
	candidate: Candidate,
	now: Date
): Promise<TickResult> {
	const { store, config } = deps;
	const provider = deps.provider as MailProvider;
	const { target, kind, rendered } = candidate;
	const nextSendAt = new Date(now.getTime() + sendSpacingMs(deps.random));
	const before = target.askedAt;
	try {
		if (!before) {
			// Kept until useSend answers: a lost answer is a possible email.
			await store.updateTarget(target.id, {
				askedAt: now,
				checkFailedAt: null,
				checkFailedDays: 0,
			});
		}
		const { providerId } = await provider.send({
			from: config.sender.from,
			replyTo: config.sender.address,
			to: target.email,
			subject: rendered.subject,
			text: rendered.body,
			headers: optOutHeaders(config, target.id),
			inReplyToId: kind === "followup" ? target.firstProviderId : null,
			idempotencyKey: `outreach-${target.id}-${kind}`,
		});
		const status = await provider.latestStatus(providerId).catch(() => null);
		const suppressed = status === "SUPPRESSED";
		await store.insertMessage({
			targetId: target.id,
			kind,
			segment: target.segment,
			templateId: rendered.templateId,
			toHash: target.emailHash,
			toMasked: target.emailMasked,
			domain: target.domain,
			subject: rendered.subject,
			status: suppressed ? "suppressed" : "sent",
			providerId,
			sentAt: now,
			sentBy: null,
		});
		await store.updateTarget(
			target.id,
			afterSend(kind, suppressed, now, providerId)
		);
		const state = await store.getState();
		await store.updateState({
			lastSendAt: now,
			nextSendAt,
			firstSendDay: state.firstSendDay ?? sgtDayKey(now),
			rampStepSince: state.rampStepSince ?? sgtDayKey(now),
		});
		await store.logEvent(
			suppressed ? "send-suppressed" : "sent",
			`${rendered.templateId} to ${target.emailMasked}`
		);
		return {
			sent: true,
			kind,
			masked: target.emailMasked,
			templateId: rendered.templateId,
		};
	} catch (error) {
		const detail = maskAddresses(
			error instanceof Error ? error.message : String(error)
		);
		await store.updateState({ nextSendAt });
		await settleFailure(store, candidate, { before, now }, error);
		await store.logEvent(
			"send-failed",
			`${rendered.templateId} to ${target.emailMasked}: ${detail.slice(0, 200)}`
		);
		return { sent: false, reason: `send failed: ${detail.slice(0, 200)}` };
	}
}
