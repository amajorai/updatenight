/** Shared outreach types (row OR). No runtime code. */

export const SEGMENTS = ["P1", "P2", "S", "L", "F", "J"] as const;
export type Segment = (typeof SEGMENTS)[number];

export const CONTACT_PURPOSES = ["contact", "press", "partnerships"] as const;
export type ContactPurpose = (typeof CONTACT_PURPOSES)[number];

export const FOUND_VIA = [
	"GitHub",
	"Hacker News",
	"your website",
	"an awesome list",
] as const;
export type FoundVia = (typeof FOUND_VIA)[number];

/** Where a recipient is, for the send window (TARGETING section 6). */
export type SendRegion = "americas" | "asia" | "europe";

export type TargetStatus =
	/** Passed every check, waiting for its first email. */
	| "queued"
	/** Failed a check; `rejectReason` says which. */
	| "rejected"
	/** First email sent; a follow-up may follow. */
	| "contacted"
	/** Follow-up sent, or no follow-up will go. Nothing more is sent. */
	| "done"
	/** Opted out, bounced, complained or suppressed later. */
	| "stopped";

export type MessageKind = "first" | "followup" | "reply";

export type MessageStatus =
	| "bounced"
	| "complained"
	| "delivered"
	| "failed"
	| "sent"
	| "suppressed";

export type SuppressionReason =
	| "angry"
	| "bounce"
	| "complaint"
	| "legal"
	| "manual"
	| "opt-out"
	| "where-from";

export interface OutreachTargetData {
	category: string | null;
	categoryUrl: string | null;
	company: string | null;
	contactPurpose: ContactPurpose;
	country: string | null;
	/** The registrable domain of the address. */
	domain: string;
	email: string;
	emailReadAt: Date;
	emailSourceText: string;
	emailSourceUrl: string;
	/** The directory entry for P1. */
	entryId: string | null;
	/** Only for S, L, F and J: their segment fields (TARGETING section 10). */
	extra: Record<string, string>;
	foundVia: FoundVia;
	greeting: string;
	listingUrl: string | null;
	project: string;
	region: SendRegion;
	segment: Segment;
	/** The recipient's IANA time zone when known; else the country's. */
	timezone: string | null;
	/** P1 only: null when under 10 or when views are not bot-filtered. */
	views30d: number | null;
}

export interface OutreachTarget extends OutreachTargetData {
	/** When useSend was first asked for the open send; null with none open. */
	askedAt: Date | null;
	/** The last day a check gave no answer, and on how many days so far. */
	checkFailedAt: Date | null;
	checkFailedDays: number;
	createdAt: Date;
	emailHash: string;
	emailMasked: string;
	firstProviderId: string | null;
	firstSentAt: Date | null;
	followUpSentAt: Date | null;
	id: string;
	origin: "finder" | "import";
	rejectReason: string | null;
	status: TargetStatus;
}

export interface OutreachMessageRecord {
	domain: string;
	id: string;
	kind: MessageKind;
	/** The id in its Message-ID header, once SES has told it. */
	mailId?: string | null;
	providerId: string | null;
	segment: Segment;
	sentAt: Date;
	/** Who sent it, for approved replies. */
	sentBy: string | null;
	status: MessageStatus;
	subject: string;
	targetId: string;
	templateId: string;
	toHash: string;
	toMasked: string;
}

export interface OutreachState {
	blocklistCheckedAt: Date | null;
	blocklistResult: string | null;
	/** Domains excluded by hand (partner talks with Jia Wei, big companies). */
	excludedDomains: string[];
	/** The P1 finder's place in the directory (last entry id read). */
	finderCursor: string | null;
	/** The SGT day of the very first send, which starts the ramp. */
	firstSendDay: string | null;
	lastSendAt: Date | null;
	nextSendAt: Date | null;
	paused: boolean;
	pausedAt: Date | null;
	pauseReason: string | null;
	rampStep: number;
	rampStepSince: string | null;
	/** Complaints count from here: a resume starts a clean slate. */
	resumedAt: Date | null;
	/** Security's one-time sign-off on the S matcher. Off until given. */
	securitySignoff: boolean;
	/** Per segment: the feature it mentions is live. */
	segmentLive: Record<Segment, boolean>;
	/** The kill switch. False stops every send at once, follow-ups too. */
	sendingEnabled: boolean;
}
