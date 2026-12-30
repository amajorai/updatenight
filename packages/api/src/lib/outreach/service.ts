/**
 * The outreach admin view and actions. Reads the queue, sends, replies,
 * opt-outs and log, and plans the next send day as a dry run: what would
 * go out, rendered, without sending anything.
 */

import { autoPauseReason } from "@updatenight/scraper/outreach/auto-pause";
import {
	capBlock,
	dailyCap,
	planDay,
	segmentDayLimit,
} from "@updatenight/scraper/outreach/caps";
import {
	OUTREACH_CEILINGS,
	type OutreachRuntimeConfig,
} from "@updatenight/scraper/outreach/config";
import { readSendCounts } from "@updatenight/scraper/outreach/counts";
import { readPauseSignals } from "@updatenight/scraper/outreach/pause-check";
import {
	SEGMENT_STARTS,
	segmentBlock,
} from "@updatenight/scraper/outreach/segments";
import type { OutreachStore } from "@updatenight/scraper/outreach/store";
import { renderFirst } from "@updatenight/scraper/outreach/templates";
import { inHolidayPause } from "@updatenight/scraper/outreach/time";
import type {
	OutreachState,
	OutreachTarget,
	Segment,
} from "@updatenight/scraper/outreach/types";

const LIST_LIMIT = 100;
/** How many queued targets the dry run plans from. */
const PLAN_POOL = 200;

const SEGMENT_BLOCK_TEXT: Record<string, string> = {
	"before-start": "segment has not started",
	"feature-off": "segment's feature is off",
	"security-signoff-missing": "needs Security's sign-off",
};

/** Rows the overview lists, read straight from Mongo. */
export interface OutreachLists {
	events: {
		actorId: string | null;
		at: string;
		detail: string;
		type: string;
	}[];
	rejected: OutreachTarget[];
	replies: {
		actions: string[];
		category: string;
		fromMasked: string;
		handled: boolean;
		/** Follow-ups that wait until this reply is handled. */
		held: number;
		id: string;
		needsPerson: boolean;
		receivedAt: string;
		subject: string;
		text: string;
	}[];
	sends: {
		id: string;
		kind: string;
		segment: string;
		sentAt: string;
		status: string;
		subject: string;
		templateId: string;
		toMasked: string;
	}[];
	suppressions: { at: string; kind: string; masked: string; reason: string }[];
	suppressionTotal: number;
}

export interface OutreachOverview {
	caps: {
		dailyCap: number;
		last24h: number;
		last30d: number;
		per24h: number;
		per30d: number;
		perYear: number;
		segmentDayLimit: number;
		today: number;
		year: number;
	};
	health: {
		bouncesInWindow: number;
		complaintsSinceResume: number;
		angryRepliesToday: number;
		sendsInWindow: number;
	};
	lists: OutreachLists;
	plan: {
		blockedBy: string | null;
		body: string | null;
		createdAt: string;
		domain: string;
		emailMasked: string;
		emailSourceUrl: string;
		id: string;
		problem: string | null;
		project: string;
		segment: Segment;
		subject: string | null;
		templateId: string;
	}[];
	queuedTotal: number;
	sender: string;
	setup: {
		inboundMail: boolean;
		inbox: boolean;
		optOutLink: boolean;
		scheduler: boolean;
		sendingApproved: boolean;
		snsTopics: number;
		usesend: boolean;
		webhookSecret: boolean;
	};
	state: {
		blocklistCheckedAt: string | null;
		blocklistResult: string | null;
		excludedDomains: string[];
		lastSendAt: string | null;
		pauseReason: string | null;
		paused: boolean;
		pausedAt: string | null;
		rampStep: number;
		sendingEnabled: boolean;
		segmentLive: Record<string, boolean>;
	};
	/** Why nothing would be sent right now, in order; empty when a send may go. */
	stoppedBy: string[];
}

function iso(value: Date | null): string | null {
	return value ? value.toISOString() : null;
}

/** Every reason no email may go right now, without changing anything. */
export function stopReasons(input: {
	config: OutreachRuntimeConfig;
	now: Date;
	pauseReason: string | null;
	capReason: string | null;
	state: OutreachState;
}): string[] {
	const { config, state } = input;
	const reasons: string[] = [];
	if (!config.sendingApproved) {
		reasons.push("The first send is not approved yet.");
	}
	if (!state.sendingEnabled) {
		reasons.push("The kill switch is on.");
	}
	if (state.paused) {
		reasons.push(`Paused: ${state.pauseReason ?? "no reason given"}.`);
	} else if (input.pauseReason) {
		reasons.push(`Would auto-pause: ${input.pauseReason}.`);
	}
	if (!config.usesend) {
		reasons.push("The useSend settings are not set on this server.");
	}
	if (!config.optOut) {
		reasons.push(
			"The opt-out link has no key or no https address on this server."
		);
	}
	if (!config.schedulerEnabled) {
		reasons.push("The send scheduler is off on this server.");
	}
	if (inHolidayPause(input.now)) {
		reasons.push("Holiday pause (24 Dec to 3 Jan).");
	}
	if (input.capReason) {
		reasons.push(`Cap reached: ${input.capReason}.`);
	}
	return reasons;
}

function blockText(segment: Segment, block: string | null): string | null {
	if (!block) {
		return null;
	}
	if (block === "before-start") {
		return `${SEGMENT_BLOCK_TEXT[block]} (starts ${SEGMENT_STARTS[segment].toISOString()})`;
	}
	return SEGMENT_BLOCK_TEXT[block] ?? block;
}

/** The dry run: the next send day's first emails, rendered, in order. */
export function dryRunPlan(input: {
	config: OutreachRuntimeConfig;
	now: Date;
	queued: OutreachTarget[];
	state: OutreachState;
}): OutreachOverview["plan"] {
	const { config, state } = input;
	// One first email per domain in a day, and none to a domain twice.
	const seen = new Set<string>();
	const unique = input.queued.filter((target) => {
		if (seen.has(target.domain)) {
			return false;
		}
		seen.add(target.domain);
		return true;
	});
	return planDay(unique, state.rampStep).map((target) => {
		const rendered = renderFirst(target, { siteUrl: config.publicSiteUrl });
		const blockedBy = blockText(
			target.segment,
			segmentBlock(target.segment, input.now, state)
		);
		return {
			blockedBy,
			body: rendered.ok ? rendered.body : null,
			createdAt: target.createdAt.toISOString(),
			domain: target.domain,
			emailMasked: target.emailMasked,
			emailSourceUrl: target.emailSourceUrl,
			id: target.id,
			problem: rendered.ok ? null : rendered.reason,
			project: target.project,
			segment: target.segment,
			subject: rendered.ok ? rendered.subject : null,
			templateId: rendered.templateId,
		};
	});
}

export async function buildOverview(input: {
	config: OutreachRuntimeConfig;
	lists: OutreachLists;
	now: Date;
	queuedTotal: number;
	store: OutreachStore;
}): Promise<OutreachOverview> {
	const { config, now, store } = input;
	const state = await store.getState();
	const [counts, signals, queued] = await Promise.all([
		readSendCounts(store, now),
		readPauseSignals(store, state, now),
		store.listQueued(PLAN_POOL),
	]);
	const pauseReason = state.paused ? null : autoPauseReason(signals);
	return {
		caps: {
			dailyCap: dailyCap(state.rampStep),
			last24h: counts.last24h,
			last30d: counts.last30d,
			per24h: OUTREACH_CEILINGS.per24h,
			per30d: OUTREACH_CEILINGS.per30d,
			perYear: OUTREACH_CEILINGS.perYear,
			segmentDayLimit: segmentDayLimit(state.rampStep),
			today: counts.today,
			year: counts.year,
		},
		health: {
			angryRepliesToday: signals.angryRepliesToday,
			bouncesInWindow: signals.bouncesInWindow,
			complaintsSinceResume: signals.complaintsSinceResume,
			sendsInWindow: signals.sendsInWindow,
		},
		lists: input.lists,
		plan: dryRunPlan({ config, now, queued, state }),
		queuedTotal: input.queuedTotal,
		sender: config.sender.from,
		setup: {
			inboundMail: config.inboundSecret !== null,
			inbox: config.inbox !== null,
			optOutLink: config.optOut !== null,
			scheduler: config.schedulerEnabled,
			sendingApproved: config.sendingApproved,
			snsTopics: config.snsTopicArns.length,
			usesend: config.usesend !== null,
			webhookSecret: config.usesendWebhookSecret !== null,
		},
		state: {
			blocklistCheckedAt: iso(state.blocklistCheckedAt),
			blocklistResult: state.blocklistResult,
			excludedDomains: state.excludedDomains,
			lastSendAt: iso(state.lastSendAt),
			pauseReason: state.pauseReason,
			paused: state.paused,
			pausedAt: iso(state.pausedAt),
			rampStep: state.rampStep,
			segmentLive: state.segmentLive,
			sendingEnabled: state.sendingEnabled,
		},
		stoppedBy: stopReasons({
			config,
			now,
			pauseReason,
			capReason: capBlock(counts, state.rampStep),
			state,
		}),
	};
}

export { LIST_LIMIT };
