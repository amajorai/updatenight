/**
 * The storage seam of outreach. The Mongo store backs the server; the
 * memory store backs the tests. Every rule (caps, suppression, pause)
 * lives in the runners, never in a store, so both behave the same.
 */
import type { ReplyCategory } from "./reply-classify.ts";
import type {
	MessageKind,
	MessageStatus,
	OutreachMessageRecord,
	OutreachState,
	OutreachTarget,
	OutreachTargetData,
	Segment,
	SuppressionReason,
	TargetStatus,
} from "./types.ts";

export interface NewTarget extends OutreachTargetData {
	emailHash: string;
	emailMasked: string;
	origin: "finder" | "import";
	rejectReason: string | null;
	status: TargetStatus;
}

export type TargetPatch = Partial<
	Pick<
		OutreachTarget,
		| "categoryUrl"
		| "email"
		| "emailReadAt"
		| "emailSourceText"
		| "firstProviderId"
		| "firstSentAt"
		| "followUpSentAt"
		| "listingUrl"
		| "rejectReason"
		| "status"
		| "views30d"
	>
>;

export interface MessageCountFilter {
	kinds?: MessageKind[];
	segment?: Segment;
	since: Date;
	statuses?: MessageStatus[];
}

export interface SuppressionEntry {
	by: string | null;
	/** The address hash, or the registrable domain. */
	key: string;
	kind: "address" | "domain";
	masked: string;
	reason: SuppressionReason;
}

export interface InboxReply {
	actions: string[];
	answeredAt: Date | null;
	answeredWith: string | null;
	category: ReplyCategory;
	fromHash: string;
	fromMasked: string;
	handled: boolean;
	handledBy: string | null;
	id: string;
	inboundId: string;
	messageIdHeader: string | null;
	receivedAt: Date;
	references: string | null;
	subject: string;
	targetId: string | null;
	text: string;
}

export type NewInboxReply = Omit<
	InboxReply,
	"answeredAt" | "answeredWith" | "handled" | "handledBy" | "id"
>;

export interface OutreachStore {
	acquireLease(owner: string, until: Date, now: Date): Promise<boolean>;
	addSuppression(entry: SuppressionEntry): Promise<void>;
	countAngryRepliesSince(since: Date): Promise<number>;
	countMessages(filter: MessageCountFilter): Promise<number>;
	/** True when the domain has claimed a publisher, org or brand. */
	domainClaimed(domain: string): Promise<boolean>;
	/** True when this pipeline sent a first email to the domain since then. */
	domainContactedSince(domain: string, since: Date): Promise<boolean>;
	/** True when an address at the domain is queued for its first email. */
	domainQueued(domain: string): Promise<boolean>;
	findMessageByProviderId(
		providerId: string
	): Promise<OutreachMessageRecord | null>;
	findReplyByInboundId(inboundId: string): Promise<InboxReply | null>;
	findTargetByHash(emailHash: string): Promise<OutreachTarget | null>;
	getReply(id: string): Promise<InboxReply | null>;
	getState(): Promise<OutreachState>;
	getTarget(id: string): Promise<OutreachTarget | null>;
	/** True when the target answered by hand (not out-of-office or bounce). */
	hasHumanReply(targetId: string): Promise<boolean>;
	insertMessage(
		message: Omit<OutreachMessageRecord, "id">
	): Promise<OutreachMessageRecord>;
	insertReply(reply: NewInboxReply): Promise<InboxReply>;
	insertTarget(target: NewTarget): Promise<OutreachTarget>;
	/** True when the address belongs to an Update Night account. */
	isMember(email: string): Promise<boolean>;
	isSuppressed(emailHash: string, domain: string): Promise<boolean>;
	/** The newest outbound message to an address hash. */
	latestMessageTo(toHash: string): Promise<OutreachMessageRecord | null>;
	/** The newest first emails and follow-ups, newest first. */
	latestOutbound(limit: number): Promise<OutreachMessageRecord[]>;
	listFollowUpsDue(sentBefore: Date, limit: number): Promise<OutreachTarget[]>;
	listQueued(limit: number): Promise<OutreachTarget[]>;
	logEvent(
		type: string,
		detail: string,
		actorId?: string | null
	): Promise<void>;
	/** Marks the address opted out for every other sender (deal invites). */
	optOutShared(email: string): Promise<void>;
	releaseLease(owner: string): Promise<void>;
	/** Overwrites a rejected target with a fresh, re-vetted one. */
	replaceTarget(id: string, target: NewTarget): Promise<OutreachTarget>;
	/** Stops every open target with this address hash or domain. */
	stopTargets(match: { domain?: string; emailHash?: string }): Promise<number>;
	updateMessage(
		id: string,
		patch: Partial<Pick<OutreachMessageRecord, "providerId" | "status">>
	): Promise<void>;
	updateReply(
		id: string,
		patch: Partial<
			Pick<
				InboxReply,
				"actions" | "answeredAt" | "answeredWith" | "handled" | "handledBy"
			>
		>
	): Promise<void>;
	updateState(patch: Partial<OutreachState>): Promise<OutreachState>;
	updateTarget(id: string, patch: TargetPatch): Promise<void>;
}
