/**
 * An in-memory OutreachStore. It backs the unit tests and behaves like the
 * Mongo store: every rule lives in the runners, so both give the same
 * answers. Member addresses and claimed domains are given up front.
 */
import { normalizeEmail } from "./address.ts";
import { DEFAULT_SEGMENT_LIVE } from "./segments.ts";
import type {
	InboxReply,
	MessageCountFilter,
	NewInboxReply,
	NewTarget,
	OutreachStore,
	SuppressionEntry,
	TargetPatch,
} from "./store.ts";
import type {
	OutreachMessageRecord,
	OutreachState,
	OutreachTarget,
} from "./types.ts";

/** The control row as it ships: the kill switch on, nothing paused. */
export function initialOutreachState(): OutreachState {
	return {
		blocklistCheckedAt: null,
		blocklistResult: null,
		excludedDomains: [],
		finderCursor: null,
		firstSendDay: null,
		lastSendAt: null,
		nextSendAt: null,
		pauseReason: null,
		paused: false,
		pausedAt: null,
		rampStep: 0,
		rampStepSince: null,
		resumedAt: null,
		securitySignoff: false,
		segmentLive: { ...DEFAULT_SEGMENT_LIVE },
		sendingEnabled: false,
	};
}

export interface OutreachLogEvent {
	actorId: string | null;
	at: Date;
	detail: string;
	type: string;
}

export interface MemoryStoreSeed {
	claimedDomains?: string[];
	members?: string[];
	now?: () => Date;
}

const OPEN_STATUSES = new Set(["queued", "contacted"]);

/** A target nobody tried to check or email yet. */
export const UNTRIED = {
	askedAt: null,
	checkFailedAt: null,
	checkFailedDays: 0,
} satisfies Partial<OutreachTarget>;

export function createMemoryOutreachStore(seed: MemoryStoreSeed = {}) {
	const now = seed.now ?? (() => new Date());
	const members = new Set((seed.members ?? []).map(normalizeEmail));
	const claimed = new Set(seed.claimedDomains ?? []);
	const targets: OutreachTarget[] = [];
	const messages: OutreachMessageRecord[] = [];
	const replies: InboxReply[] = [];
	const suppressions: (SuppressionEntry & { at: Date })[] = [];
	const events: OutreachLogEvent[] = [];
	const sharedOptOuts = new Set<string>();
	let state = initialOutreachState();
	let lease: { owner: string; until: Date } | null = null;
	let ids = 0;
	// 24 hex digits like a Mongo id, so an id can go into a signed link.
	const nextId = () => (++ids).toString(16).padStart(24, "0");

	const newestFirst = (rows: OutreachMessageRecord[]) =>
		rows.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());

	const store: OutreachStore = {
		acquireLease(owner, until, at) {
			if (
				lease &&
				lease.owner !== owner &&
				lease.until.getTime() > at.getTime()
			) {
				return Promise.resolve(false);
			}
			lease = { owner, until };
			return Promise.resolve(true);
		},
		addSuppression(entry) {
			const exists = suppressions.some(
				(row) => row.kind === entry.kind && row.key === entry.key
			);
			if (!exists) {
				suppressions.push({ ...entry, at: now() });
			}
			return Promise.resolve();
		},
		countAngryRepliesSince(since) {
			return Promise.resolve(
				replies.filter(
					(reply) =>
						reply.category === "angry" &&
						reply.receivedAt.getTime() >= since.getTime()
				).length
			);
		},
		countMessages(filter: MessageCountFilter) {
			return Promise.resolve(
				messages.filter(
					(message) =>
						message.sentAt.getTime() >= filter.since.getTime() &&
						(!filter.kinds || filter.kinds.includes(message.kind)) &&
						(!filter.statuses || filter.statuses.includes(message.status)) &&
						(!filter.segment || filter.segment === message.segment)
				).length
			);
		},
		domainContactedSince(domain, since) {
			return Promise.resolve(
				messages.some(
					(message) =>
						message.domain === domain &&
						message.kind === "first" &&
						message.sentAt.getTime() >= since.getTime()
				)
			);
		},
		domainClaimed(domain) {
			return Promise.resolve(claimed.has(domain));
		},
		domainQueued(domain) {
			return Promise.resolve(
				targets.some(
					(target) => target.domain === domain && target.status === "queued"
				)
			);
		},
		findReplyByInboundId(inboundId) {
			return Promise.resolve(
				replies.find((reply) => reply.inboundId === inboundId) ?? null
			);
		},
		findTargetByHash(emailHash) {
			return Promise.resolve(
				targets.find((target) => target.emailHash === emailHash) ?? null
			);
		},
		findMessageByProviderId(providerId) {
			return Promise.resolve(
				messages.find((message) => message.providerId === providerId) ?? null
			);
		},
		findMessagesByMailIds(mailIds, limit) {
			const found = messages.filter(
				(message) => message.mailId && mailIds.includes(message.mailId)
			);
			return Promise.resolve(newestFirst(found).slice(0, limit));
		},
		findMessagesBySubject(subject, limit) {
			const found = messages.filter(
				(message) => message.kind !== "reply" && message.subject === subject
			);
			return Promise.resolve(newestFirst(found).slice(0, limit));
		},
		getReply(id) {
			return Promise.resolve(replies.find((reply) => reply.id === id) ?? null);
		},
		hasHumanReply(targetId) {
			return Promise.resolve(
				replies.some(
					(reply) =>
						reply.targetId === targetId &&
						!["bounce", "out-of-office"].includes(reply.category)
				)
			);
		},
		heldTargetIds() {
			const held = replies
				.filter((reply) => !reply.handled)
				.flatMap((reply) => reply.heldTargetIds);
			return Promise.resolve([...new Set(held)]);
		},
		getState() {
			return Promise.resolve({ ...state });
		},
		getTarget(id) {
			return Promise.resolve(
				targets.find((target) => target.id === id) ?? null
			);
		},
		insertMessage(message) {
			const row = { ...message, id: nextId() };
			messages.push(row);
			return Promise.resolve(row);
		},
		insertReply(reply: NewInboxReply) {
			const row: InboxReply = {
				heldTargetIds: [],
				needsPerson: false,
				...reply,
				answeredAt: null,
				answeredWith: null,
				handled: false,
				handledBy: null,
				id: nextId(),
			};
			replies.push(row);
			return Promise.resolve(row);
		},
		insertTarget(target: NewTarget) {
			const row: OutreachTarget = {
				...target,
				...UNTRIED,
				createdAt: now(),
				firstProviderId: null,
				firstSentAt: null,
				followUpSentAt: null,
				id: nextId(),
			};
			targets.push(row);
			return Promise.resolve(row);
		},
		isMember(email) {
			return Promise.resolve(members.has(normalizeEmail(email)));
		},
		isSuppressed(emailHash, domain) {
			return Promise.resolve(
				suppressions.some(
					(row) =>
						(row.kind === "address" && row.key === emailHash) ||
						(row.kind === "domain" && row.key === domain)
				)
			);
		},
		latestOutbound(limit) {
			return Promise.resolve(
				messages
					.filter((message) => message.kind !== "reply")
					.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime())
					.slice(0, limit)
			);
		},
		latestMessageTo(toHash) {
			const sent = messages
				.filter(
					(message) => message.toHash === toHash && message.kind !== "reply"
				)
				.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
			return Promise.resolve(sent[0] ?? null);
		},
		listFollowUpsDue(sentBefore, limit, except = []) {
			return Promise.resolve(
				targets
					.filter(
						(target) =>
							target.status === "contacted" &&
							target.followUpSentAt === null &&
							target.firstSentAt !== null &&
							target.firstSentAt.getTime() <= sentBefore.getTime() &&
							!except.includes(target.id)
					)
					.slice(0, limit)
			);
		},
		listQueued(limit) {
			return Promise.resolve(
				targets
					.filter((target) => target.status === "queued")
					.sort(
						(a, b) =>
							(a.checkFailedAt?.getTime() ?? 0) -
							(b.checkFailedAt?.getTime() ?? 0)
					)
					.slice(0, limit)
			);
		},
		logEvent(type, detail, actorId = null) {
			events.push({ type, detail, actorId: actorId ?? null, at: now() });
			return Promise.resolve();
		},
		optOutShared(email) {
			sharedOptOuts.add(normalizeEmail(email));
			return Promise.resolve();
		},
		releaseLease(owner) {
			if (lease?.owner === owner) {
				lease = null;
			}
			return Promise.resolve();
		},
		replaceTarget(id, target) {
			const index = targets.findIndex((row) => row.id === id);
			const existing = targets[index];
			if (!existing) {
				return Promise.reject(new Error("target not found"));
			}
			const row: OutreachTarget = {
				...existing,
				...target,
				...UNTRIED,
				firstProviderId: null,
				firstSentAt: null,
				followUpSentAt: null,
			};
			targets[index] = row;
			return Promise.resolve(row);
		},
		stopTargets(match) {
			let stopped = 0;
			for (const target of targets) {
				const hit =
					(match.emailHash && target.emailHash === match.emailHash) ||
					(match.domain && target.domain === match.domain);
				if (hit && OPEN_STATUSES.has(target.status)) {
					target.status = "stopped";
					stopped++;
				}
			}
			return Promise.resolve(stopped);
		},
		updateMessage(id, patch) {
			const message = messages.find((row) => row.id === id);
			if (message) {
				Object.assign(message, patch);
			}
			return Promise.resolve();
		},
		updateReply(id, patch) {
			const reply = replies.find((row) => row.id === id);
			if (reply) {
				Object.assign(reply, patch);
			}
			return Promise.resolve();
		},
		updateState(patch) {
			state = { ...state, ...patch };
			return Promise.resolve({ ...state });
		},
		updateTarget(id, patch: TargetPatch) {
			const target = targets.find((row) => row.id === id);
			if (target) {
				Object.assign(target, patch);
			}
			return Promise.resolve();
		},
	};

	return {
		store,
		targets,
		messages,
		replies,
		suppressions,
		events,
		sharedOptOuts,
	};
}
